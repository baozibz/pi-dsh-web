import { launch } from "./harness.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { textOf } from "../server/store.ts";

const useCodex = process.argv.includes("--codex");
if (useCodex)
  assert.ok(process.env.PI_CODEX_MODEL, "请在 .env 中配置 PI_CODEX_MODEL");
const server = await launch({
  PI_CODEX_MODEL: useCodex ? process.env.PI_CODEX_MODEL : "",
  PI_MODELS: process.env.TEST_MODEL || "qwen2.5:7b",
});
const { api, wait, root } = server;
try {
  const { id } = await api("new", { space: "default" });
  const expected = readFileSync(join(root, "note.txt"), "utf8");
  await api("prompt", {
    id,
    text: "使用 read 工具读取 note.txt。文件里有一个随机编号，收到工具返回值后直接原样输出这个编号。",
  });
  const h = await wait(id);
  console.log(
    h.session.status,
    h.session.error,
    h.session.steps,
    h.session.usage,
  );
  for (const m of h.messages) {
    console.log(m.role, m.toolName || "", textOf(m).slice(0, 300));
    if (m.role === "assistant")
      for (const c of m.content)
        if (c.type === "toolCall" && c.name === "read")
          console.log("read arguments", c.arguments);
  }
  assert.equal(h.session.status, "done");
  if (useCodex)
    assert.equal(h.messages.at(-1).model, process.env.PI_CODEX_MODEL);
  assert.ok(
    h.messages.some(
      (m: { role: string; toolName: string; content: string }) =>
        m.role === "toolResult" &&
        m.toolName === "read" &&
        textOf(m) === expected,
    ),
  );
  assert.ok(textOf(h.messages.at(-1)).includes(expected));
  assert.ok(h.session.usage > 0);
} finally {
  await server.close();
}
