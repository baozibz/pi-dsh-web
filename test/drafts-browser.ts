import assert from "node:assert/strict";
import { chromium, type Browser } from "playwright-core";
import { launch } from "./harness.ts";

const service = await launch({
  PI_MODELS: "mock",
  PI_BASE_URL: "http://127.0.0.1:1/v1",
});
let browser: Browser;
try {
  const a = await service.api("new", { space: "default", title: "A" });
  const b = await service.api("new", { space: "default", title: "B" });
  const other = await service.api("space", {
    name: "Other",
    path: "other",
    create: true,
  });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const prompt = page.locator("#prompt");
  const send = page.locator("#send");
  const attachments = page.locator("#attachments button");
  const open = (id: string) =>
    page.locator(`#sessions [data-act=session][data-id="${id}"]`).click();
  const workspace = (id: string) =>
    page.locator(`[data-act=workspace][data-id="${id}"]`).click();
  const upload = async (name: string) => {
    await page.locator("#upload").setInputFiles({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from("private attachment"),
    });
    await attachments.filter({ hasText: name }).waitFor();
  };
  const storage = () => page.evaluate(() => JSON.stringify(sessionStorage));

  await page.goto(service.url + "/#token=" + service.token);
  const active = page.locator("#sessions .active");
  if ((await active.getAttribute("data-id")) !== "default")
    await workspace("default");
  await prompt.fill("Default workspace");
  await upload("default.txt");
  await workspace(other.id);
  assert.equal(await prompt.inputValue(), "");
  assert.equal(await attachments.count(), 0);
  await prompt.fill("Other workspace");
  await workspace("default");
  assert.equal(await prompt.inputValue(), "Default workspace");
  assert.equal(await attachments.count(), 1);
  assert.doesNotMatch(await storage(), /default\.txt|private attachment/);
  await page.reload();
  assert.equal(await prompt.inputValue(), "Default workspace");
  assert.equal(await attachments.count(), 0);

  await page.evaluate(
    (id) => sessionStorage.setItem("draft:" + id, "Legacy A"),
    a.id,
  );
  await page.reload();
  await open(a.id);
  assert.equal(await prompt.inputValue(), "Legacy A");
  await prompt.fill("A unsent");
  const secondTab = await context.newPage();
  await secondTab.goto(service.url);
  await secondTab
    .locator(`#sessions [data-act=session][data-id="${b.id}"]`)
    .click();
  await secondTab.close();
  await page.reload();
  assert.equal(await prompt.inputValue(), "A unsent");
  await prompt.fill("");
  assert.doesNotMatch(await storage(), /A unsent/);
  const largeText = "x".repeat(65537);
  await prompt.fill(largeText);
  assert.ok(!(await storage()).includes(largeText));
  await open(b.id);
  await open(a.id);
  assert.equal((await prompt.inputValue()).length, largeText.length);

  // Hold acknowledgements until after the user changes conversations
  // or edits the same conversation. No external model requests are needed.
  async function holdPrompt() {
    const release = Promise.withResolvers<void>();
    await page.route(
      "**/api/prompt",
      async (route) => {
        await release.promise;
        await route.fulfill({ json: {} });
      },
      { times: 1 },
    );
    const started = page.waitForRequest("**/api/prompt");
    await send.click();
    const request = (await started).postDataJSON();
    return {
      request,
      async finish() {
        const refreshed = page.waitForResponse("**/api/state");
        release.resolve();
        await refreshed;
      },
    };
  }

  await prompt.fill("A submitted");
  const first = await holdPrompt();
  assert.equal(first.request.id, a.id);
  await open(b.id);
  await prompt.fill("B unsent");
  await upload("b.txt");
  assert.equal(await send.isEnabled(), true);
  await first.finish();
  assert.equal(await prompt.inputValue(), "B unsent");
  assert.equal(await attachments.count(), 1);
  await open(a.id);
  assert.equal(await prompt.inputValue(), "");

  await prompt.fill("Old text");
  await upload("old.txt");
  const second = await holdPrompt();
  assert.match(second.request.text, /old\.txt/);
  await prompt.fill("New text");
  await upload("new.txt");
  await second.finish();
  assert.equal(await prompt.inputValue(), "New text");
  assert.equal(await attachments.count(), 1);
  assert.equal(await attachments.innerText(), "new.txt");

  async function failedPrompt(steer = false) {
    await page.route(
      "**/api/prompt",
      (route) => route.fulfill({ status: 409, json: { error: "busy" } }),
      { times: 1 },
    );
    const response = page.waitForResponse("**/api/prompt");
    if (steer) await prompt.press("Control+Enter");
    else await send.click();
    const request = (await response).request().postDataJSON();
    await page.locator("#send:enabled").waitFor();
    assert.equal(request.steer, steer);
    assert.ok(request.requestId);
    return request.requestId;
  }
  const failed = await failedPrompt();
  assert.equal(await prompt.inputValue(), "New text");
  assert.equal(await attachments.count(), 1);
  assert.equal(await send.isEnabled(), true);
  assert.equal(await failedPrompt(), failed);
  assert.doesNotMatch(await storage(), new RegExp(failed));
  const inserted = await failedPrompt(true);
  assert.notEqual(inserted, failed);
  assert.equal(await failedPrompt(true), inserted);
  const queued = await failedPrompt();
  assert.notEqual(queued, inserted);
  await prompt.fill("Edited");
  const edited = await failedPrompt();
  assert.notEqual(edited, queued);
  await upload("added.txt");
  const added = await failedPrompt();
  assert.notEqual(added, edited);
  await attachments.filter({ hasText: "added.txt" }).click();
  const removed = await failedPrompt();
  assert.notEqual(removed, added);
  await attachments.click();
  const retry = await failedPrompt();
  const success = await holdPrompt();
  assert.equal(success.request.requestId, retry);
  await success.finish();
  assert.equal(await prompt.inputValue(), "");
  await prompt.fill("Edited");
  assert.notEqual(await failedPrompt(), retry);

  // A slow creation must target the returned ID without selecting it
  // over B or replaying the original blank draft.
  await page.locator("#fresh").click();
  assert.equal(await prompt.inputValue(), "Default workspace");
  const release = Promise.withResolvers<void>();
  await page.route("**/api/new", async (route) => {
    await release.promise;
    await route.continue();
  });
  await page.route("**/api/prompt", (route) => route.fulfill({ json: {} }));
  const creating = page.waitForRequest("**/api/new");
  await send.click();
  await creating;
  await open(b.id);
  const created = page.waitForResponse("**/api/new");
  const posted = page.waitForRequest("**/api/prompt");
  release.resolve();
  const session = await (await created).json();
  const request = (await posted).postDataJSON();
  assert.equal(request.id, session.id);
  assert.equal(request.text, "Default workspace");
  await page.locator(`#sessions [data-id="${session.id}"]`).first().waitFor();
  assert.equal(await prompt.inputValue(), "B unsent");
  assert.equal(await attachments.count(), 1);
  assert.equal(
    await page.locator("#sessions .active").getAttribute("data-id"),
    b.id,
  );
  await page.locator("#fresh").click();
  assert.equal(await prompt.inputValue(), "");
  await workspace(other.id);
  assert.equal(await prompt.inputValue(), "Other workspace");

  // Opening the newly announced session via SSE before /new responds
  // must not replace the draft typed there.
  const announced = Promise.withResolvers<string>();
  const acknowledge = Promise.withResolvers<void>();
  await page.route("**/api/new", async (route) => {
    const response = await route.fetch();
    announced.resolve((await response.json()).id);
    await acknowledge.promise;
    await route.fulfill({ response });
  });
  await send.click();
  const sessionId = await announced.promise;
  await open(sessionId);
  await prompt.fill("Typed after announcement");
  const submitted = page.waitForRequest("**/api/prompt");
  acknowledge.resolve();
  assert.equal((await submitted).postDataJSON().id, sessionId);
  await page.locator("#fresh").click();
  await open(sessionId);
  assert.equal(await prompt.inputValue(), "Typed after announcement");

  await page.keyboard.press("Control+,");
  await page.locator("[data-act=logout]").click();
  await page.locator("#login").waitFor();
  assert.doesNotMatch(await storage(), /pi:draft:|B unsent|Other workspace/);
  assert.deepEqual(errors, []);
  console.log(
    "Draft isolation, two-tab reload, delayed create/send, retry IDs and logout passed",
  );
} finally {
  await browser?.close();
  await service.close();
}
