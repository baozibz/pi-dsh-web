import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { launch } from "./harness.ts";
import { change } from "../server/store.ts";

const server = await launch({
  PI_MODELS: process.env.TEST_MODEL || "qwen3:8b",
});
const file = "result.txt";
const path = join(server.root, file);
const value = "PI-" + randomUUID().slice(0, 8);
let browser: import("playwright-core").Browser;
try {
  const { id } = await server.api("new", {
    space: "default",
    permission: "ask",
    profile: "minimal",
  });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(server.url + "/#token=" + server.token);
  await page.locator('#sessions button[data-id="' + id + '"]').click();
  await page.fill(
    "#prompt",
    "请仅调用 write 工具创建文件 " +
      file +
      "，内容必须为 " +
      value +
      "，不加引号、换行或其他文字。写入成功后回复 OK。",
  );
  await page.click("#send");
  await page.waitForSelector('#approvals [data-act="approve"]', {
    timeout: 180000,
  });
  const req = (await server.api("state")).approvals.find(
    (r: { sid: string }) => r.sid === id,
  );
  assert.equal(req.kind, "修改文件");
  assert.equal(req.detail, change(server.root, file, value).patch);
  assert.equal(existsSync(path), false);
  await page
    .locator('#approvals [data-act="approve"][data-id="' + req.id + '"]')
    .click();
  const history = await server.wait(id);
  assert.equal(history.session.status, "done");
  assert.equal(history.changes.length, 1);
  assert.equal(readFileSync(path, "utf8"), value);
  await page.locator('#bar [data-act="drawer"]').click();
  await page.locator('#tabs [data-id="changes"]').click();
  page.once("dialog", (d) => d.accept());
  await page.locator('#tools [data-act="undo"]').click();
  await page.getByText("已撤销", { exact: false }).first().waitFor();
  assert.equal(existsSync(path), false);
  console.log("Actual model write, browser approval and undo passed", value);
} finally {
  await browser?.close();
  await server.close();
}
