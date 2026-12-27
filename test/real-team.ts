import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { launch } from "./harness.ts";
import { textOf } from "../server/store.ts";
import type { History } from "../shared/types.ts";

const model = process.env.PI_CODEX_MODEL;
assert.ok(model, "在 .env 中配置 PI_CODEX_MODEL 后再运行");
const server = await launch({ PI_CODEX_MODEL: model });
try {
  const { api, wait } = server;
  const { id } = await api("new", {
    space: "default",
    model,
    permission: "read",
    team: true,
  });
  const code = "TEAM-" + randomUUID().slice(0, 8);
  const task = await api("team_task_create", {
    id,
    subject: "核对编号",
    description: "验收编号 " + code,
  });
  await api("prompt", {
    id,
    text: "请只用团队工具操作共享任务板。先用 team_task_list 列出可认领任务，再用 team_task_get 读出唯一任务的详情。使用 team_task_update 携带最新版本先 claim 再 complete 该任务。最后只回复验收编号，不要读取文件。",
  });
  const history: History = await wait(id);
  assert.equal(history.session.status, "done", history.session.error);
  const names = history.messages.flatMap((m) =>
    m.role === "toolResult" && !m.isError ? [m.toolName] : [],
  );
  console.log(model, names);
  for (const n of ["team_task_list", "team_task_get", "team_task_update"])
    assert.ok(names.includes(n));
  assert.equal(history.messages.at(-1).role, "assistant");
  assert.ok(textOf(history.messages.at(-1)).includes(code));
  const saved = await api("team_task_get", { id, task_id: task.id });
  assert.equal(saved.owner, "lead");
  assert.equal(saved.status, "completed");
  assert.equal(saved.revision, 3);
  console.log(
    "Codex claimed and completed the task, returned the random value and persisted v3",
  );
} finally {
  await server.close();
}
