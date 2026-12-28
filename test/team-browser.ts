import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { launch } from "./harness.ts";
import {
  card,
  checkNote,
  checkReport,
  updateReport,
  populateBoard,
} from "./board-ui.ts";

const service = await launch();
let browser: import("playwright-core").Browser;
try {
  const { id } = await service.api("new", {
    space: "default",
    title: "团队任务检查",
  });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(service.url + "/#token=" + service.token);
  await page.locator('#sessions button[data-id="' + id + '"]').click();
  await populateBoard(page);
  const target = card(page, updateReport);
  const click = async (title: string, action: string) =>
    card(page, title)
      .locator("[data-act=board-" + action + "]")
      .click();
  assert.equal(await target.locator("[data-act=board-claim]").count(), 0);
  await page.click('#teamRows [data-id="waiting"]');
  assert.equal(await page.locator("#teamRows article").count(), 1);
  await page.click('#teamRows [data-id="all"]');
  await click(checkNote, "complete");
  await target.getByText(/前置已完成 1 \/ 2/).waitFor();
  assert.equal(await target.locator(".danger").count(), 0);
  await click(checkReport, "reassign");
  await page.click("dialog button.primary");
  await click(checkReport, "complete");
  await target.getByText("可认领", { exact: true }).waitFor();

  const task_id = await target.getAttribute("data-task");
  await target.locator("[data-act=boardItem]").click();
  await page.fill("[name=description]", "不应覆盖");
  // Hold the SSE refreshes on either side of a manual reload. The editor
  // must use its own fresh response even while a later request is pending.
  const statePath = "**/api/state";
  const early = Promise.withResolvers<void>();
  const reload = Promise.withResolvers<void>();
  let manual = false;
  await page.route(statePath, async (route) => {
    const gate = manual ? reload : early;
    const response = await route.fetch();
    await gate.promise;
    await route.fulfill({ response });
  });
  const sync = page.waitForRequest(statePath);
  await service.api("team_task_update", {
    id,
    task_id,
    expected_revision: 1,
    action: "edit",
    description: "另一个客户端已更新",
  });
  await sync;
  await page.click("dialog button.primary");
  await page.locator("#formError").filter({ hasText: "版本冲突" }).waitFor();
  assert.equal(await page.inputValue("[name=description]"), "不应覆盖");
  manual = true;
  await Promise.all([
    page.waitForRequest(statePath),
    page.click("dialog [data-act=boardReload]"),
  ]);
  manual = false;
  await Promise.all([
    page.waitForRequest(statePath),
    service.api("update", { id, title: "团队任务检查 · 另一端" }),
  ]);
  reload.resolve();
  try {
    await page.getByText("编辑任务 · v2").waitFor();
  } finally {
    early.resolve();
    await page.unrouteAll({ behavior: "wait" });
  }
  assert.equal(
    await page.inputValue("[name=description]"),
    "另一个客户端已更新",
  );
  await page.fill("[name=description]", "两项核对完毕");
  await page.click("dialog button.primary");
  await target.getByText("两项核对完毕").waitFor();
  await click(updateReport, "claim");
  await click(updateReport, "release");
  await click(updateReport, "claim");
  await click(updateReport, "complete");
  await click(updateReport, "reopen");
  await target.getByText("可认领", { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await click(updateReport, "delete");
  await page.click("dialog button.primary");
  await page.locator("#teamRows").waitFor();
  assert.equal(await target.count(), 0);
  const deleted = await service.api("team_task_get", { id, task_id });
  assert.equal(deleted.status, "deleted");
  assert.equal(deleted.revision, 9);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.click("#bar [data-act=drawer]");
  await page.click('#tabs [data-id="activity"]');
  const activity = page.locator("#teamActivity");
  await activity.getByText(/共享任务 · 2 \/ 2/).waitFor();
  await activity.locator("summary").first().click();
  await activity
    .getByText(/负责人 · 主会话/)
    .first()
    .waitFor();
  await activity.locator("[data-act=team]").click();
  await page.click("dialog [data-act=toggleTeam]");
  await page.getByText("确认关闭", { exact: true }).click();
  await activity.waitFor({ state: "hidden" });
  await page.click("#bar [data-act=agents]");
  await page.click("dialog [data-act=team]");
  await card(page, checkReport).waitFor();
  assert.equal(await page.locator("#teamRows article").count(), 2);
  assert.deepEqual(errors, []);
  console.log(
    "Team board: dependencies, scopes, filters, stale editor, actions and 390px OK",
  );
} finally {
  await browser?.close();
  await service.close();
}
