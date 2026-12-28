import { chromium } from "playwright-core";
import { launch } from "./harness.ts";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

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
  await service.api("settings", { steps: 10, mask: true });
  const a = await service.api("new", { space, title: "作业 A" }),
    b = await service.api("new", { space, title: "作业 B" });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  let fullReads = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/jobs")) fullReads++;
  });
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
  // Hold the last response for A until B has rendered.
  const captured = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const delivered = Promise.withResolvers<void>();
  await page.route(
    "**/api/jobUpdates",
    async (route) => {
      const reply = await route.fetch();
      captured.resolve();
      await resume.promise;
      await route.fulfill({ response: reply });
      delivered.resolve();
    },
    { times: 1 },
  );
  await page.locator("[data-act=refreshJobs]").click();
  await captured.promise;
  await open(b.id);
  await jobs.getByText("没有后台任务").waitFor();
  resume.resolve();
  await delivered.promise;
  await jobs.getByText("没有后台任务").waitFor();
  assert.ok(!(await jobs.innerText()).includes("TASK_SCOPE_TEST"));
  await open(a.id);
  await jobs.locator("pre").filter({ hasText: "TASK_SCOPE_TEST" }).waitFor();
  await jobs.locator("[data-act=kill]").click();
  await jobs.locator("summary").filter({ hasText: "已取消" }).waitFor();
  await start(
    win
      ? "echo ('sk-' + 'X' * 16); 1..25 | ForEach-Object { Write-Output ('LINE_' + $_) }; exit 7"
      : "printf 'sk-%016d\\n' 0; seq 1 25 | sed 's/^/LINE_/'; exit 7",
  );
  const failed = jobs.locator("details").filter({ hasText: "已失败" });
  await failed.locator("summary").filter({ hasText: "退出 7" }).waitFor();
  const filter = page.getByLabel("任务状态", { exact: true });
  const search = page.getByLabel("搜索任务或输出");
  await filter.selectOption("failed");
  assert.equal(await jobs.locator("details:visible").count(), 1);
  await search.fill("line_4");
  assert.equal(await failed.locator("pre").textContent(), "LINE_4");
  const file = page.waitForEvent("download");
  await failed.locator("[data-act=downloadJob]").click();
  const saved = await file;
  assert.match(saved.suggestedFilename(), /^job-.+\.log$/);
  const exported = await readFile(await saved.path(), "utf8");
  assert.match(exported, /^sk-••••••\r?\nLINE_1\r?\n/);
  assert.match(exported, /LINE_25\s*$/);
  await search.fill("no-such-match");
  await page.getByText("没有匹配的任务").waitFor();
  await search.fill("");
  await filter.selectOption("");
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
  const response = page.waitForResponse((r) =>
    r.url().endsWith("/api/jobUpdates"),
  );
  await page.locator("[data-act=refreshJobs]").click();
  const idle = await (await response).json();
  assert.deepEqual(
    idle.map((item: { text: string }) => item.text),
    ["", ""],
  );
  assert.equal(fullReads, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page
      .locator("#tools")
      .evaluate((node) => node.scrollWidth <= node.clientWidth),
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  // Make the process wait until the browser has read the first prefix.
  // The next write evicts part of that prefix but leaves some overlap.
  await service.api("settings", { steps: 10, outputLimit: 1024, mask: true });
  await start(
    win
      ? "[Console]::Write('A' * 400); while (!(Test-Path resume.txt)) { Start-Sleep -Milliseconds 50 }; [Console]::Write('B' * 750 + 'END')"
      : "printf '%0400d' 0 | tr 0 A; until test -f resume.txt; do sleep 0.05; done; printf '%0750d' 0 | tr 0 B; printf END",
  );
  const current = jobs.locator("details").first();
  await current
    .locator("pre")
    .filter({ hasText: "A".repeat(400) })
    .waitFor();
  await writeFile(join(service.root, "resume.txt"), "go");
  await current.locator("summary").filter({ hasText: "已完成" }).waitFor();
  assert.equal(
    await current.locator("pre").textContent(),
    "A".repeat(271) + "B".repeat(750) + "END",
  );
  assert.match(await current.locator("small").textContent(), /129 .*已丢弃/);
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
    "Session isolation, late response, incremental log, filters, masked download, mobile, reload, stop and exit 7 passed",
  );
} finally {
  await browser?.close();
  model.closeAllConnections();
  model.close();
  await service.close();
}
