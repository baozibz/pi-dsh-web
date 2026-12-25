import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { textOf } from "../server/store.ts";
import type { History, State } from "../shared/types.ts";
import { launch } from "./harness.ts";

const model = process.env.PI_CODEX_MODEL;
assert.ok(model, "需要启用 PI_CODEX_MODEL");
const service = await launch({ PI_CODEX_MODEL: model });
try {
  const { api, root } = service;
  const space = "default";
  const { id } = await api("new", { space, permission: "ask", model });
  const expected = readFileSync(join(root, "note.txt"), "utf8");
  const win = process.platform === "win32";
  const tool = win ? "pwsh" : "bash";
  const command = win ? "Get-Content -LiteralPath note.txt" : "cat note.txt";
  await api("prompt", {
    id,
    text:
      "检验后台任务。请严格依次调用 " +
      tool +
      "（command 参数必须完全等于 " +
      command +
      "，run_in_background=true），再用 job_output 读取刚才的 job_id，wait=true。只输出读到的随机编号，不使用其他工具，不要重复运行命令。",
  });
  let approved = false;
  const deadline = Date.now() + 160000;
  while (Date.now() < deadline) {
    const state: State = await api("state");
    const request = state.approvals.find((r) => r.sid === id);
    if (request) {
      // Only the one fixed read command in the test workspace may run.
      const allow =
        !approved &&
        request.kind === "后台执行命令" &&
        request.detail === command;
      await api("answer", { id: request.id, ok: allow });
      assert.ok(allow, "模型请求了预期之外的操作，已拒绝");
      approved = true;
    }
    if (state.sessions.find((s) => s.id === id)?.status !== "running") break;
    await delay(200);
  }
  const history: History = await api("history", { id });
  assert.ok(approved);
  assert.equal(history.session.status, "done");
  const results = history.messages.filter((m) => m.role === "toolResult");
  const started = results.find((m) => m.toolName === tool);
  const collected = results.find((m) => m.toolName === "job_output");
  assert.ok(started && collected && !started.isError && !collected.isError);
  const jobId = JSON.parse(textOf(started)).job_id;
  const result = JSON.parse(textOf(collected));
  assert.ok(jobId);
  assert.equal(result.job.id, jobId);
  assert.equal(result.job.code, 0);
  assert.equal(result.text.trim(), expected);
  const last = history.messages.at(-1);
  assert.ok(last.role === "assistant" && last.model === model);
  assert.ok(textOf(last).includes(expected));
  const jobs = await api("jobs", { space, sid: id });
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].id, jobId);
  assert.equal(jobs[0].status, "completed");
  console.log(
    model,
    tool,
    "approval, background job, job_output and random value verified",
  );
} finally {
  await service.close();
}
