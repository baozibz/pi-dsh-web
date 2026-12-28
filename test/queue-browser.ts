import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import { once } from "node:events";
import { chromium, type Browser } from "playwright-core";
import { launch } from "./harness.ts";

// Gate each streamed response at the HTTP boundary so navigation and a reload
// happen while both classes of input are actually queued in the Pi agent.
const replies: ServerResponse[] = [];
const model = createServer(async (req, res) => {
  for await (const _ of req) {
    /* consume request */
  }
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write(": waiting\n\n");
  replies.push(res);
});
function release() {
  const response = replies.shift();
  assert.ok(response);
  const chunk = (delta: object, finish_reason: string | null) =>
    "data: " +
    JSON.stringify({
      id: "test",
      model: "mock",
      object: "chat.completion.chunk",
      choices: [{ index: 0, delta, finish_reason }],
    }) +
    "\n\n";
  response.end(
    chunk({ role: "assistant", content: "done" }, null) +
      chunk({}, "stop") +
      "data: [DONE]\n\n",
  );
}

model.listen(0, "127.0.0.1");
await once(model, "listening");
const address = model.address();
assert.ok(typeof address === "object" && address);
const service = await launch({
  PI_MODELS: "mock",
  PI_BASE_URL: "http://127.0.0.1:" + address.port + "/v1",
});
let browser: Browser;
try {
  const { api } = service;
  const space = "default";
  const a = await api("new", { space, title: "任务 A" });
  const b = await api("new", { space, title: "任务 B" });
  const send = (text: string, steer = false) =>
    api("prompt", { id: a.id, requestId: text, text, steer });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(service.url + "/#token=" + service.token);
  const open = (id: string) =>
    page.locator('#sessions button[data-id="' + id + '"]').click();
  const queue = page.locator("#queue");
  const expectQueue = async (...items: string[]) => {
    await page.waitForFunction((expected) => {
      const rows = document.querySelectorAll("#queue > div");
      return (
        rows.length === expected.length &&
        expected.every((line, index) => rows[index].textContent === line)
      );
    }, items);
    assert.deepEqual(await queue.locator("div").allTextContents(), items);
  };
  const waitForModel = async () => {
    for (let i = 0; !replies.length && i < 200; i++)
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    assert.equal(replies.length, 1);
  };
  await open(a.id);
  await send("first");
  await waitForModel();
  await send("after");
  const after = "已排队 · after",
    next = "优先插话 · next";
  await expectQueue(after);
  await send("after");
  await send("next", true);
  await expectQueue(next, after);
  await open(b.id);
  await expectQueue();
  await open(a.id);
  await expectQueue(next, after);
  await page.reload();
  await expectQueue(next, after);
  await page.waitForLoadState("networkidle");
  release();
  await waitForModel();
  await expectQueue(after);
  release();
  await waitForModel();
  await expectQueue();
  await send("cancel");
  await expectQueue("已排队 · cancel");
  await api("stop", { id: a.id });
  const history = await service.wait(a.id);
  assert.equal(history.session.status, "aborted");
  assert.deepEqual(history.queue, []);
  await expectQueue();
  assert.deepEqual(errors, []);
  console.log(
    "Queue order, retries, navigation, reload, consumption and cancellation passed",
  );
} finally {
  await browser?.close();
  model.closeAllConnections();
  model.close();
  await service.close();
}
