import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { launch } from "./harness.ts";
import type { State, History } from "../shared/types.ts";
import { textOf } from "../server/store.ts";

const model = process.env.PI_CODEX_MODEL;
assert.ok(model, "需要配置 PI_CODEX_MODEL");
const app = await launch({ PI_CODEX_MODEL: model });
try {
  const { api, wait } = app;
  const state: State = await api("state");
  const p = state.extensions.find((x) => x.id === "textstats");
  const label = "test-" + randomUUID().slice(0, 8);
  await api("extension", {
    id: p.id,
    action: "enable",
    revision: p.revision,
    config: { label, includeSpaces: false },
  });
  const { id } = await api("new", {
    space: "default",
    permission: "ask",
    model,
  });
  const text = "Pi 统计";
  await api("prompt", {
    id,
    text:
      "请只调用一次 pi__textstats__count，text 参数严格传入「" +
      text +
      "」（不含引号）。不要用其他工具。只回复工具返回的 label 值。",
  });
  let approved = false;
  for (let i = 0; i < 600; i++) {
    const current: State = await api("state");
    const a = current.approvals.find((x) => x.sid === id);
    if (a) {
      assert.equal(a.kind, "插件工具 · pi__textstats__count");
      assert.deepEqual(JSON.parse(a.detail), { text });
      assert.equal(approved, false);
      await api("answer", { id: a.id, ok: true });
      approved = true;
    }
    if (current.sessions.find((x) => x.id === id)?.status !== "running") break;
    await sleep(200);
  }
  const result: History = await wait(id);
  assert.equal(result.session.status, "done", result.session.error);
  assert.equal(approved, true);
  const tool = result.messages.find(
    (m) =>
      m.role === "toolResult" &&
      m.toolName === "pi__textstats__count" &&
      !m.isError,
  );
  assert.ok(tool);
  assert.deepEqual(JSON.parse(textOf(tool)), {
    label,
    characters: 4,
    han: 2,
    lines: 1,
  });
  assert.ok(textOf(result.messages.at(-1)).includes(label));
  console.log(
    model,
    "approved pi__textstats__count once, verified counts and random label returned by model",
  );
} finally {
  await app.close();
}
