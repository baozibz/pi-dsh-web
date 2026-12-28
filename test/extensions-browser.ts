import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { launch } from "./harness.ts";
import { mkdirSync } from "node:fs";

const app = await launch();
let browser: import("playwright-core").Browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", async (dialog) => {
    assert.match(dialog.message(), /主机权限/);
    await dialog.accept();
  });
  await page.goto(app.url + "/#token=" + app.token);
  const act = (name: string) =>
    page
      .locator('[data-act="' + name + '"]:visible')
      .first()
      .click();
  await act("plugins");
  await page.click('[data-act="pluginFilter"][data-id="runtime"]');
  await act("extensionHelp");
  await page.getByText("npm run plugin:new -- my-count").waitFor();
  const opened = page.waitForEvent("popup");
  await act("extensionGuide");
  const docs = await opened;
  await docs.locator("#c-extensions").waitFor();
  assert.ok(docs.url().endsWith("/docs/#c-extensions"));
  await docs.close();
  await page.locator("dialog [data-act=close]").first().click();
  await act("scanExtensions");
  await page.getByText("已扫描插件目录").waitFor();
  const card = page.locator('[data-plugin="textstats"]');
  const action = (op: string) =>
    card.locator('[data-act="' + op + 'Extension"]').click();
  const shortcut = page.locator("#shortcuts [data-act=extensionCommand]");
  assert.equal(await shortcut.count(), 0);
  await action("enable");
  await card.getByText("pi__textstats__count", { exact: true }).waitFor();
  await shortcut.waitFor();
  await action("configure");
  await page.fill('[name="opt_label"]', "统计字数");
  await page.uncheck('[name="mode_batch"]');
  await page.click("dialog form button.primary");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await shortcut.getByText("统计字数").waitFor();
  assert.ok(!(await card.innerText()).includes("批量工具模式"));
  await action("reload");
  await page.getByText("已重载", { exact: true }).waitFor();
  mkdirSync("test-results", { recursive: true });
  await page.evaluate(
    () => (document.querySelector<HTMLElement>("#toast").hidden = true),
  );
  await page.screenshot({
    path: process.argv.includes("--capture")
      ? "assets/guide/runtime.png"
      : "test-results/runtime.png",
  });
  await shortcut.click();
  assert.match(await page.inputValue("#prompt"), /pi__textstats__count/);
  await page.fill("#prompt", "/textstats.");
  await page.locator("#pop [data-act=extensionCommand]").click();
  assert.match(await page.inputValue("#prompt"), /^请用 pi__textstats__count/);
  await page.fill("#prompt", "/textstats.count");
  await page.press("#prompt", "Enter");
  assert.match(await page.inputValue("#prompt"), /^请用 pi__textstats__count/);
  assert.equal((await app.api("state")).sessions.length, 0);
  await act("plugins");
  await page.click('[data-act="pluginFilter"][data-id="runtime"]');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForSelector("#app.fold");
  await card.waitFor();
  assert.ok(
    await page.evaluate(() =>
      ["#page", "body"].every((sel) => {
        const el = document.querySelector(sel);
        return el.scrollWidth <= el.clientWidth + 1;
      }),
    ),
  );
  await page.screenshot({ path: "test-results/runtime-phone.png" });
  await action("disable");
  await shortcut.waitFor({ state: "detached" });
  await card.getByText("已停用", { exact: true }).waitFor();
  const group = page.locator('[data-plugin="shell"]');
  await group.locator("[data-act=disableExtension]").click();
  await group.getByText("已停用", { exact: true }).waitFor();
  await group.locator("[data-act=enableExtension]").click();
  await group.getByText("运行中", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Extension management, profile scope, hot reload, sidebar, slash command and mobile layout passed",
  );
} finally {
  await browser?.close();
  await app.close();
}
