import assert from "node:assert/strict";
import { chromium, type Browser } from "playwright-core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { launch } from "./harness.ts";
import type { History, State } from "../shared/types.ts";
import { textOf } from "../server/store.ts";

const bin = process.env.PI_OPENCODE_BIN;
assert.ok(bin, "配置 PI_OPENCODE_BIN 后再运行本测试");
const local = process.env.TEST_MODEL;
const model = local || process.env.PI_CODEX_MODEL;
assert.ok(model, "需要配置 PI_CODEX_MODEL 或本机 Ollama 的 TEST_MODEL");
const server = await launch({
  PI_OPENCODE_BIN: bin,
  PI_MODELS: model,
  ...(local ? {} : { PI_CODEX_MODEL: model, PI_MODELS: "" }),
});
let browser: Browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const p = await browser.newPage();
  p.setDefaultTimeout(10000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(server.url + "/#token=" + server.token);
  const backend = p.locator('#selectors [data-act="backend"]');
  assert.equal((await backend.innerText()).trim(), "Pi");
  await backend.click();
  await p.click("[data-act=setBackend][data-id=opencode]");
  await p.click("#model");
  await p
    .locator("[data-act=setModel]")
    .filter({ hasText: model })
    .first()
    .click();
  await p.click("#permission");
  await p.click("[data-act=perm][data-id=read]");
  const expected = readFileSync(join(server.root, "note.txt"), "utf8");
  await p.fill(
    "#prompt",
    "请调用一次 read 工具读取 note.txt，收到工具结果后，原样输出文件里的编号。",
  );
  await p.click("#send");
  await p.waitForSelector("#thread .user");
  const state: State = await server.api("state");
  const s = state.sessions[0];
  assert.equal(s.model, model);
  assert.equal(s.backend, "opencode");
  assert.equal(s.permission, "read");
  const h: History = await server.wait(s.id);
  assert.equal(h.session.status, "done", h.session.error);
  assert.ok(
    h.messages.some(
      (m) =>
        m.role === "toolResult" &&
        m.toolName === "read" &&
        !m.isError &&
        textOf(m).includes(expected),
    ),
  );
  assert.ok(textOf(h.messages.at(-1)).includes(expected));
  await p
    .locator(".assistant .markdown")
    .filter({ hasText: expected })
    .last()
    .waitFor();
  await p.screenshot({ path: "test-results/opencode.png" });
  await p.reload();
  assert.equal((await backend.innerText()).trim(), "OpenCode");
  await backend.click();
  await p.click("[data-act=setBackend][data-id=pi]");
  await backend.filter({ hasText: "Pi" }).waitFor();
  assert.equal(
    (await server.api("history", { id: s.id })).session.backend,
    "pi",
  );
  assert.deepEqual(errors, []);
  console.log(
    model,
    "OpenCode + real read tool + UI reply + persistence + Pi switch verified",
  );
} finally {
  await browser?.close();
  await server.close();
}
