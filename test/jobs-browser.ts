import { chromium } from "playwright-core";
import { launch } from "./harness.ts";
import assert from "node:assert/strict";

import { createServer } from "node:http";
const model = createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.write(": waiting for manual cancellation\n\n");
});
await new Promise<void>((resolve) => model.listen(0, "127.0.0.1", resolve));
const service = await launch({
  PI_MODELS: "mock",
  PI_BASE_URL:
    "http://127.0.0.1:" +
    (model.address() as import("node:net").AddressInfo).port +
    "/v1",
});
let browser: import("playwright-core").Browser;
try {
  const space = "default";
  const a = await service.api("new", { space, title: "作业 A" }),
    b = await service.api("new", { space, title: "作业 B" });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(service.url + "/#token=" + service.token);
  const open = async (id: string) =>
    page.locator('#sessions button[data-id="' + id + '"]').click();
  const jobs = page.locator("#jobRows");
  await open(a.id);
  await page.locator('#bar [data-act="drawer"]').click();
  await page.locator('#tabs [data-id="jobs"]').click();
  const start = async (text: string) => {
    await page.locator("[data-act=job]").click();
    await page.fill("[name=value]", text);
    await page.locator("dialog button.primary").click();
  };
  const win = process.platform === "win32";
  await start(
    "echo TASK_SCOPE_TEST; " + (win ? "Start-Sleep -Seconds 20" : "sleep 20"),
  );
  await jobs.locator("pre").filter({ hasText: "TASK_SCOPE_TEST" }).waitFor();
  await page
    .locator('#bar [data-id="jobs"]')
    .filter({ hasText: "1/1" })
    .waitFor();
  await open(b.id);
  await jobs.getByText("没有后台任务").waitFor();
  assert.ok(!(await jobs.innerText()).includes("TASK_SCOPE_TEST"));
  await open(a.id);
  await jobs.locator("pre").filter({ hasText: "TASK_SCOPE_TEST" }).waitFor();
  await jobs.locator("[data-act=kill]").click();
  await jobs.locator("summary").filter({ hasText: "已取消" }).waitFor();
  await start(
    win
      ? "1..25 | ForEach-Object { Write-Output ('LINE_' + $_) }; exit 7"
      : "seq 1 25 | sed 's/^/LINE_/'; exit 7",
  );
  const failed = jobs.locator("details").filter({ hasText: "已失败" });
  await failed.locator("summary").filter({ hasText: "退出 7" }).waitFor();
  await failed.locator("[data-act=expandJob]").click();
  await failed
    .locator("pre")
    .filter({ hasText: /LINE_1\r?\n/ })
    .waitFor();
  await page.reload();
  await page
    .locator('#bar [data-id="jobs"]')
    .filter({ hasText: "0/2" })
    .click();
  await jobs.locator("summary").filter({ hasText: "已取消" }).waitFor();
  assert.equal(await jobs.locator("details").count(), 2);
  await page.locator("#tabs [data-act=drawer]").click();
  await page.locator("#bar [data-act=agents]").click();
  await page.locator("dialog [data-act=child]").click();
  await page.fill("dialog [name=text]", "等待停止");
  await page.locator("dialog button.primary").click();
  const child = page
    .locator("#sessions button[data-act=session].active")
    .filter({ hasText: "等待停止" });
  await child.waitFor();
  const childId = await child.getAttribute("data-id");
  await open(a.id);
  await page.locator("#bar [data-act=agents]").click();
  await page.locator("dialog [data-act=stopChild]").click();
  assert.equal((await service.wait(childId)).session.status, "aborted");
  assert.equal(
    (await service.api("history", { id: a.id })).session.status,
    "idle",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Two-session visibility, live output, stop, exit 7, expand, reload and stopping a child passed",
  );
} finally {
  await browser?.close();
  model.closeAllConnections();
  model.close();
  await service.close();
}
