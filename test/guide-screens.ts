import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { launch } from "./harness.ts";

// Only the model responses are scripted. Pi executes the real read and edit tools.
const model = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const messages = JSON.parse(body).messages;
  const last = messages.at(-1);
  const edit = JSON.stringify(last.content).includes("PI-9603");
  const call = last.role === "user";
  const delta = call
    ? {
        role: "assistant",
        tool_calls: [
          {
            index: 0,
            id: edit ? "update_note" : "read_note",
            type: "function",
            function: {
              name: edit ? "edit" : "read",
              arguments: JSON.stringify(
                edit
                  ? { path: "note.txt", oldText: "PI-7284", newText: "PI-9603" }
                  : { path: "note.txt" },
              ),
            },
          },
        ],
      }
    : {
        role: "assistant",
        content: edit
          ? "已将 note.txt 中的编号改为 PI-9603。"
          : "文件中的编号是 **PI-7284**。",
      };
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const [item, finish_reason] of [
    [delta, null],
    [{}, call ? "tool_calls" : "stop"],
  ]) {
    res.write(
      "data: " +
        JSON.stringify({
          object: "chat.completion.chunk",
          id: "demo",
          model: "demo",
          choices: [{ index: 0, delta: item, finish_reason }],
        }) +
        "\n\n",
    );
  }
  res.end("data: [DONE]\n\n");
});
await new Promise<void>((ok) => model.listen(0, "127.0.0.1", ok));
const service = await launch({
  PI_MODELS: "demo",
  PI_BASE_URL:
    "http://127.0.0.1:" +
    (model.address() as import("node:net").AddressInfo).port +
    "/v1",
});
let browser: import("playwright-core").Browser;
try {
  const { api, root } = service;
  const path = join(root, "note.txt");
  writeFileSync(path, "PI-7284\n");
  const { id } = await api("new", {
    space: "default",
    permission: "ask",
    title: "核对文件编号",
  });
  const dir = "assets/guide";
  mkdirSync(dir, { recursive: true });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const p = await browser.newPage({
    viewport: { width: 1200, height: 756 },
    deviceScaleFactor: 1.5,
    colorScheme: "light",
  });
  p.setDefaultTimeout(8000);
  await p.goto(service.url + "/#token=" + service.token);
  const act = async (name: string, scope = "") =>
    p
      .locator(scope + " [data-act=" + name + "]:visible")
      .first()
      .click();
  const shot = async (file: string, targets: string[] = [], scope = "body") => {
    const frame = p.locator(scope);
    await frame.waitFor();
    await p.evaluate(() => document.fonts.ready.then(() => {}));
    await p.waitForTimeout(280);
    // Number the actual controls before the browser captures the frame.
    await p.evaluate((names) => {
      const parent = document.querySelector("dialog[open]") || document.body;
      names.forEach((name, i) => {
        const node = document.querySelector(name);
        if (!node) throw Error("Missing target " + name);
        const r = node.getBoundingClientRect();
        const box = document.createElement("div");
        box.dataset.guide = "true";
        box.style.cssText =
          "position:fixed;pointer-events:none;z-index:2147483645;border-radius:8px;border:2px solid #1c65cf;box-shadow:0 0 0 1px #ffffffcc;box-sizing:border-box;left:" +
          (r.left - 3) +
          "px;top:" +
          (r.top - 3) +
          "px;width:" +
          (r.width + 6) +
          "px;height:" +
          (r.height + 6) +
          "px";
        const number = document.createElement("span");
        number.style.cssText =
          "position:absolute;display:grid;place-items:center;" +
          (parent === document.body ? "left:-11px;" : "right:-11px;") +
          (r.top < 20 ? "bottom:-16px" : "top:-16px") +
          ";background:#104baf;color:white;border:2px solid white;width:24px;height:24px;font:700 14px Arial;border-radius:50%;box-shadow:0 2px 5px #00153429;";
        number.textContent = String(i + 1);
        box.append(number);
        parent.append(box);
      });
    }, targets);
    const clip = await frame.boundingBox();
    if (scope === "#drawer" || scope === "#chat") {
      const last = await p
        .locator(
          scope === "#drawer"
            ? "#tools details:last-child"
            : file === "approval"
              ? "#approvals"
              : "#messages",
        )
        .boundingBox();
      if (file === "approval") clip.y = last.y - 10;
      clip.height = Math.min(
        p.viewportSize().height - clip.y,
        last.y + last.height + 16 - clip.y,
      );
    }
    await p.screenshot({
      clip,
      path: join(dir, file + ".png"),
      animations: "disabled",
      caret: "hide",
    });
    await p.evaluate(() =>
      document.querySelectorAll("[data-guide]").forEach((el) => el.remove()),
    );
    console.log(file);
  };
  await p.locator('#sessions button[data-id="' + id + '"]').click();
  await act("drawer", "#bar");
  await act("openFile");
  assert.match(await p.inputValue("#editor"), /PI-7284/);
  await p.fill("#prompt", "请用 read 读取 note.txt，告诉我文件里的编号。");
  await shot("workspace", [
    "#tools [data-act=saveFile]",
    "#permission",
    "#model",
    "#send",
  ]);
  await act("drawer", "#tabs");
  await p.click("#send");
  await p
    .locator(".assistant .markdown")
    .filter({ hasText: "PI-7284" })
    .waitFor();
  await p.getByText("调用 read", { exact: true }).click();
  await p.getByText("read · 已执行", { exact: true }).click();
  await shot("read", [], "#chat");
  await act("trace", "#bar");
  await p
    .locator("#traceRows")
    .getByText(/工具 · read/)
    .first()
    .waitFor();
  await shot(
    "trace",
    ["#traceSearch", "#traceBar [data-act=traceCalls]"],
    "#chat",
  );
  await act("trace", "#bar");
  await p.click("#permission");
  await p.locator('#pop [data-id="ask"]').waitFor();
  await shot("permissions", [], "#pop");
  await p.keyboard.press("Escape");
  await p.fill(
    "#prompt",
    "用 edit 把 note.txt 里的编号改为 PI-9603，保留换行。",
  );
  await p.click("#send");
  await p.locator("#approvals [data-act=approve]").waitFor();
  assert.equal(readFileSync(path, "utf8"), "PI-7284\n");
  await shot(
    "approval",
    ["#approvals [data-act=reject]", "#approvals [data-act=approve]"],
    "#chat",
  );
  await act("approve", "#approvals");
  const result = await service.wait(id);
  assert.equal(result.session.status, "done");
  assert.equal(readFileSync(path, "utf8"), "PI-9603\n");
  await act("drawer", "#bar");
  const tab = async (name: string) =>
    p.locator('#tabs [data-id="' + name + '"]').click();
  await tab("changes");
  await p.locator("#tools [data-act=undo]").waitFor();
  await shot("undo", ["#tools [data-act=undo]"], "#drawer");
  p.once("dialog", (d) => d.accept());
  await act("undo", "#tools");
  await p.getByText("已撤销", { exact: false }).first().waitFor();
  assert.equal(readFileSync(path, "utf8"), "PI-7284\n");
  await tab("jobs");
  const job = async (command: string) => {
    await act("job");
    await p.fill("dialog [name=value]", command);
    await p.locator("dialog button.primary").click();
  };
  const win = process.platform === "win32";
  await job("echo CHECK_FAILED; exit 7");
  await p.locator("#jobRows summary").filter({ hasText: "退出 7" }).waitFor();
  await job(
    win ? "Get-Content note.txt; Start-Sleep 45" : "cat note.txt; sleep 45",
  );
  await p.locator("#jobRows pre").filter({ hasText: "PI-7284" }).waitFor();
  await shot(
    "jobs",
    ["#tools [data-act=job]", "#jobRows details:first-child [data-act=kill]"],
    "#drawer",
  );
  await act("kill", "#jobRows");
  await p.locator("#jobRows summary").filter({ hasText: "已取消" }).waitFor();
  await act("drawer", "#tabs");
  await act("agents", "#bar");
  await act("team", "dialog");
  for (const title of ["核对 note.txt 当前编号", "更新报告中的编号"]) {
    await act("boardItem", "dialog");
    await p.fill("dialog [name=title]", title);
    if (title.startsWith("更新"))
      await p.selectOption("dialog [name=dependency]", { index: 1 });
    else await p.selectOption("dialog [name=status]", "active");
    await p.locator("dialog button.primary").click();
    await p.getByText(title, { exact: true }).first().waitFor();
  }
  await p.getByText(/被依赖阻塞/).waitFor();
  await shot("team", [], "dialog[open]");
  await p.keyboard.press("Escape");
  await act("tasks");
  await act("createTask");
  await p.fill("dialog [name=name]", "每月核对编号");
  await p.fill("dialog [name=prompt]", "读取 note.txt，报告当前编号。");
  await p.selectOption("dialog [name=target]", "new_once");
  await p.selectOption("dialog [name=kind]", "rrule");
  await p.fill(
    "dialog [name=rrule]",
    "DTSTART;TZID=Asia/Shanghai:20250901T080000\nRRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
  );
  await p.setViewportSize({ width: 1200, height: 1050 });
  await p.locator("dialog [name=name]").focus();
  await shot(
    "schedule",
    ["dialog [name=target]", "dialog [name=rrule]"],
    "dialog[open]",
  );
  await p.locator("dialog button.primary").click();
  for (const n of [1, 2]) {
    await act("runTask", "#page");
    await p
      .locator("#page [data-act=taskLog]")
      .filter({ hasText: "查看记录 · " + n })
      .waitFor();
  }
  await act("taskLog", "#page");
  const records = p.locator("dialog .entry [data-act=session]");
  assert.equal(await records.count(), 2);
  assert.equal(
    await records.first().getAttribute("data-id"),
    await records.last().getAttribute("data-id"),
  );
  await shot("receipts", [], "dialog[open]");
} finally {
  await browser?.close();
  model.closeAllConnections();
  model.close();
  await service.close();
}
