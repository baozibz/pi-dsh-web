import { chromium } from "playwright-core";
import { launch } from "./harness.ts";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { zipSync, strToU8 } from "fflate";
import { join } from "node:path";
const server = await launch({
  PI_MODELS: process.env.TEST_MODEL || "qwen3:8b",
});
let browser: import("playwright-core").Browser;
try {
  mkdirSync("test-results", { recursive: true });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  });
  const p = await context.newPage();
  p.setDefaultTimeout(6000);
  const errors: string[] = [];
  p.on("pageerror", (e) => {
    console.log("pageerror", e.message);
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 200));
  });
  await p.goto(server.url + "/#token=" + server.token);
  await p.waitForTimeout(750);
  const shot = async (name: string) =>
    p.screenshot({ path: "test-results/" + name + ".png" });
  const click = (act: string, parent = "") =>
    p
      .locator(parent + ' [data-act="' + act + '"]:visible')
      .first()
      .click();
  await shot("home");
  console.log((await p.locator("body").innerText()).slice(0, 240));
  const widthBefore = (await p.locator("#side").boundingBox()).width;
  await p.locator("[data-resize=side]").press("ArrowRight");
  assert.equal(
    (await p.locator("#side").boundingBox()).width,
    widthBefore + 12,
  );
  await p.locator("[data-resize=side]").dblclick();
  await p.keyboard.press("Control+/");
  await p.click('[data-act="recordKey"][data-id="sidebar"]');
  await p.keyboard.press("Control+Alt+N");
  await p.getByText(/冲突/).waitFor();
  await p.keyboard.press("Control+Alt+M");
  await p.waitForSelector("#recording", { state: "hidden" });
  await p.keyboard.press("Control+Alt+M");
  await p.waitForSelector("#app.fold");
  await p.keyboard.press("Control+Alt+M");
  await click("resetKeys");
  await click("plugins");
  await p.click('#page [data-id="discover"]');
  await click("install", "#page");
  await p.getByText("已安装", { exact: true }).last().waitFor();
  await shot("plugins");
  await p.click('#page [data-id="all"]');
  await click("pinPlugin");
  await p.waitForSelector("#shortcuts button");
  await click("space", "#side");
  await click("browseSpace");
  await p.waitForFunction(
    () => document.querySelector<HTMLInputElement>("[name=path]").value === ".",
  );
  await p.keyboard.press("Escape");
  await click("tasks");
  await shot("tasks");
  await click("createTask");
  await p.fill("[name=name]", "日常检查");
  await p.fill("[name=prompt]", "请只回复 OK。");
  await p.selectOption("dialog [name=target]", "new_once");
  await p.selectOption("dialog [name=kind]", "rrule");
  await p.fill(
    "dialog [name=rrule]",
    "DTSTART;TZID=Asia/Shanghai:20300101T090000\nRRULE:FREQ=DAILY",
  );
  await p.click("dialog button.primary");
  const row = p.locator("#page .entry").filter({ hasText: "日常检查" });
  await row.filter({ hasText: "复用独立会话" }).waitFor();
  assert.match(await row.innerText(), /RRULE/);
  await row.locator("[data-act=runTask]").click();
  const log = row
    .locator("[data-act=taskLog]")
    .filter({ hasText: "查看记录 · 1" });
  await log.waitFor({ timeout: 120000 });
  await log.click();
  const receipt = await p.locator("dialog .entry").innerText();
  assert.match(receipt, /已完成/);
  await p.keyboard.press("Escape");
  await click("toggleTask");
  await click("new", "#side");
  await click("drawer", "#bar");
  await click("openFile");
  assert.match(await p.inputValue("#editor"), /^PI-/);
  await shot("files");
  writeFileSync(
    join(server.root, "preview.docx"),
    zipSync({
      "word/document.xml": strToU8(
        '<w:document xmlns:w="urn:word"><w:p><w:t>Preview test</w:t></w:p></w:document>',
      ),
    }),
  );
  await click("backFiles");
  await p.click('[data-id="preview.docx"]');
  await p.getByText("Preview test", { exact: true }).waitFor();
  await p.click('[data-id="terminal"]');
  await p.waitForSelector(".xterm");
  await p.waitForTimeout(1700);
  await p.keyboard.type("echo PI_TERM_OK");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(900);
  await shot("terminal");
  await p.waitForFunction(
    () =>
      document
        .querySelector<HTMLElement>(".xterm-rows")
        .innerText.match(/PI_TERM_OK/g)?.length >= 2,
  );
  const firstTerminal = await p.inputValue("#termSelect");
  await click("renameTerminal");
  await p.fill("[name=value]", "交互终端一");
  await p.click("dialog button.primary");
  await p.waitForFunction(
    () =>
      document.querySelector("#termSelect option")?.textContent ===
      "交互终端一",
  );
  await click("newTerminal");
  await p.waitForFunction(
    () => document.querySelectorAll("#termSelect option").length === 2,
  );
  assert.notEqual(await p.inputValue("#termSelect"), firstTerminal);
  p.once("dialog", (d) => d.accept());
  await click("endTerminal");
  await p.waitForFunction(
    () => document.querySelectorAll("#termSelect option").length === 1,
  );
  assert.equal(await p.inputValue("#termSelect"), firstTerminal);
  await click("drawer", "#tabs");
  await click("drawer", "#bar");
  await p.click('[data-id="terminal"]');
  await p.waitForFunction(() =>
    document
      .querySelector<HTMLElement>(".xterm-rows")
      ?.innerText.includes("PI_TERM_OK"),
  );
  const second = await p.context().newPage();
  await second.goto(server.url);
  await second.click('#bar [data-act="drawer"]');
  await second.click('[data-id="terminal"]');
  await second.click('[data-act="takeTerminal"]');
  await click("takeTerminal");
  await second.close();
  await p.click('#tabs [data-id="jobs"]');
  await click("job");
  await p.fill("[name=value]", "echo PI_JOB_STREAM");
  await p.click("dialog button.primary");
  await p.waitForFunction(
    () =>
      document
        .querySelector("#jobRows pre")
        ?.textContent.includes("PI_JOB_STREAM") &&
      document
        .querySelector("#jobRows summary")
        ?.textContent.includes("退出 0"),
  );
  await click("drawer", "#tabs");
  const expected = readFileSync(join(server.root, "note.txt"), "utf8");
  await p.fill(
    "#prompt",
    "使用 read 工具读取 note.txt。文件里有一个随机编号，收到工具返回值后直接原样输出这个编号。",
  );
  await p.click("#send");
  await p.waitForFunction(
    () =>
      document.querySelector<HTMLElement>(".assistant .markdown")?.innerText
        .length > 0 || document.querySelector("#run .danger"),
    null,
    { timeout: 180000 },
  );
  await p.waitForTimeout(500);
  await shot("chat");
  console.log((await p.locator("#thread").innerText()).slice(-420));
  assert.ok(
    (await p.locator(".assistant .markdown").last().innerText()).includes(
      expected,
    ),
  );
  await p.reload();
  await p.locator(".assistant .markdown").last().waitFor();
  assert.ok(
    (await p.locator(".assistant .markdown").last().innerText()).includes(
      expected,
    ),
  );
  await p.locator("#sessions button.item.active").click({ button: "right" });
  await p.waitForSelector("#pop [data-act=log]");
  await p.keyboard.press("Escape");
  await click("saveReply");
  await p.fill("[name=value]", "answer.md");
  await p.click("dialog button.primary");
  await p.waitForSelector("#editor");
  assert.ok(
    readFileSync(join(server.root, "answer.md"), "utf8").includes(expected),
  );
  await p.click('#tabs [data-id="activity"]');
  await p.getByText("交付与变更", { exact: true }).waitFor();
  await click("drawer", "#tabs");
  await click("rateGood");
  await p.waitForSelector('[data-act="rateGood"].selected');
  await click("trace");
  await p.fill("#traceSearch", "toolCallId");
  await p.getByText("工具 · read", { exact: false }).first().waitFor();
  assert.match(await p.locator("#traceRows").innerText(), /durationMs/);
  await p.fill("#traceSearch", "");
  await click("traceScale");
  await click("traceCalls");
  await shot("trace");
  await click("agents");
  await p.getByText("运行工作流", { exact: true }).waitFor();
  await click("team");
  await click("boardItem");
  await p.fill("[name=title]", "确认交付内容");
  await p.click("dialog button.primary");
  await p.getByText("确认交付内容", { exact: true }).waitFor();
  await shot("team");
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload();
  await p.locator(".assistant .markdown").last().waitFor();
  await shot("mobile");
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  assert.deepEqual(errors, []);
  console.log("Browser + actual Pi tool + reload OK");
} finally {
  await browser?.close();
  await server.close();
}
