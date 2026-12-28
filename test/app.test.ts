import test from "node:test";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { launch } from "./harness.ts";
import type { Task } from "../shared/types.ts";
import { nextTime } from "../server/schedule.ts";
import { Store } from "../server/store.ts";

async function setup(
  t: import("node:test").TestContext,
  options: Record<string, string> = {},
) {
  const calls: {
    messages: Record<string, any>[];
    tools: { function: { name: string } }[];
  }[] = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const payload = JSON.parse(body);
    calls.push(payload);
    const last = payload.messages.at(-1);
    const text = Array.isArray(last.content)
      ? last.content.map((c: { text: string }) => c.text).join("")
      : last.content;
    const readZero = last.role === "user" && text === "readZero";
    const background = last.role === "user" && text === "testBackground";
    const notification =
      last.role === "user" && text.startsWith("后台任务状态通知");
    const delegate =
      last.role === "user" &&
      (text === "delegate-wait" || text === "delegate-notify");
    const resume = last.role === "user" && text === "resume-agent";
    const waitForChild =
      last.role === "tool" &&
      payload.messages.at(-2).tool_calls?.[0].function.name === "subagent_fork";
    if (text === "slow-reader") await delay(600);
    const extension =
      last.role === "user" && (text === "testCount" || text === "manageShell");
    const call =
      extension ||
      delegate ||
      resume ||
      waitForChild ||
      background ||
      notification ||
      readZero ||
      (last.role === "user" && text === "change");
    if (text === "wait") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(": wait\n\n");
      return;
    }
    const delta = call
      ? {
          role: "assistant",
          tool_calls: [
            {
              index: 0,
              id: notification
                ? "collect"
                : waitForChild
                  ? "waitResult"
                  : resume
                    ? "resume"
                    : "abc",
              type: "function",
              function: extension
                ? text === "testCount"
                  ? {
                      name: "pi__textstats__count",
                      arguments: JSON.stringify({ text: "Pi 测试" }),
                    }
                  : {
                      name: "plugin_manager",
                      arguments: JSON.stringify({
                        action: "disable",
                        id: "shell",
                      }),
                    }
                : delegate
                  ? {
                      name:
                        text === "delegate-wait" ? "subagent_fork" : "subagent",
                      arguments: JSON.stringify({
                        name: "reader",
                        description: "读者",
                        prompt: "slow-reader",
                      }),
                    }
                  : waitForChild
                    ? { name: "wait_agent", arguments: "{}" }
                    : resume
                      ? {
                          name: "send_message",
                          arguments: JSON.stringify({
                            agent: "reader",
                            message: "another turn",
                          }),
                        }
                      : {
                          name: notification
                            ? "job_output"
                            : background
                              ? process.platform === "win32"
                                ? "pwsh"
                                : "bash"
                              : readZero
                                ? "read"
                                : "write",
                          arguments: JSON.stringify(
                            background
                              ? {
                                  command: "echo NOTICE_VALUE",
                                  run_in_background: true,
                                }
                              : notification
                                ? { job_id: text.split("\n")[1].split(" ")[0] }
                                : readZero
                                  ? { path: "note.txt", offset: 0, limit: 0 }
                                  : {
                                      path: "sample.txt",
                                      content: "hello",
                                    },
                          ),
                        },
            },
          ],
        }
      : { role: "assistant", content: "model-reply" };
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const [d, finish_reason] of [
      [delta, null],
      [{}, call ? "tool_calls" : "stop"],
    ])
      res.write(
        "data: " +
          JSON.stringify({
            object: "chat.completion.chunk",
            id: "fixture",
            model: "mock",
            choices: [{ index: 0, delta: d, finish_reason }],
          }) +
          "\n\n",
      );
    res.end("data: [DONE]\n\n");
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const app = await launch({
    PI_MODELS: "mock",
    PI_BASE_URL:
      "http://127.0.0.1:" +
      (server.address() as import("node:net").AddressInfo).port +
      "/v1",
    ...options,
  });
  t.after(async () => {
    await app.close();
    server.closeAllConnections();
    server.close();
  });
  const { id } = await app.api("new", { space: "default", permission: "ask" });
  return { ...app, calls, id };
}
const oc = process.env.PI_OPENCODE_BIN;
test("OpenCode needs a configured server executable and an explicit choice", async (t) => {
  const { api, id } = await setup(t);
  assert.equal((await api("state")).openCodeEnabled, false);
  assert.equal((await api("history", { id })).session.backend, "pi");
  await assert.rejects(
    api("new", { space: "default", backend: "opencode" }),
    /PI_OPENCODE_BIN/,
  );
  await assert.rejects(api("update", { id, backend: "other" }), /未知执行后端/);
  await assert.rejects(
    api("update", { id, backend: "opencode" }),
    /PI_OPENCODE_BIN/,
  );
});
test(
  "OpenCode ACP dispatches workspace tools, preserves history and can switch back to Pi",
  { skip: !oc },
  async (t) => {
    const { api, id, root, wait, calls } = await setup(t, {
      PI_OPENCODE_BIN: oc,
    });
    assert.equal((await api("state")).openCodeEnabled, true);
    await api("update", { id, backend: "opencode" });
    await api("prompt", { id, text: "readZero" });
    const h = await wait(id);
    assert.equal(h.session.status, "done", h.session.error);
    assert.equal(h.session.backend, "opencode");
    assert.equal(calls.length, 2);
    assert.deepEqual(
      h.messages.map((m: { role: string }) => m.role),
      ["user", "assistant", "toolResult", "assistant"],
    );
    assert.equal(h.messages[2].toolName, "read");
    assert.equal(
      h.messages[2].content[0].text,
      readFileSync(join(root, "note.txt"), "utf8"),
    );
    assert.ok(calls[0].tools.some((t) => t.function.name === "read"));
    assert.equal(h.messages.at(-1).content[0].text, "model-reply");
    const copy = await api("fork", { id });
    assert.equal(copy.backend, "opencode");
    await api("update", { id, backend: "pi" });
    await api("prompt", { id, text: "again" });
    assert.equal((await wait(id)).session.status, "done");
    assert.equal(calls.length, 3);
    assert.equal(calls[2].messages.filter((x) => x.role === "tool").length, 1);
  },
);
test(
  "OpenCode respects approval, plugin enablement and read-only mode",
  { skip: !oc },
  async (t) => {
    const { api, id, root, wait, calls } = await setup(t, {
      PI_OPENCODE_BIN: oc,
    });
    const state: import("../shared/types.ts").State = await api("state");
    const plugin = state.extensions.find((p) => p.id === "textstats");
    await api("extension", {
      id: plugin.id,
      action: "enable",
      revision: plugin.revision,
      config: { label: "checked", includeSpaces: true },
    });
    await api("update", { id, backend: "opencode" });
    for (const [text, kind, ok] of [
      ["change", "修改文件", false],
      ["testCount", "插件工具 · pi__textstats__count", true],
      ["change", "修改文件", true],
    ] as const) {
      await api("prompt", { id, text });
      let request;
      for (let i = 0; i < 250 && !request; i++) {
        const current = await api("state");
        request = current.approvals[0];
        if (current.sessions[0].status !== "running") break;
        if (!request) await delay(60);
      }
      assert.equal(
        request?.kind,
        kind,
        (await api("history", { id })).session.error,
      );
      await assert.rejects(api("update", { id, backend: "pi" }));
      assert.equal(existsSync(join(root, "sample.txt")), false);
      await api("answer", { id: request.id, ok });
      const h = await wait(id);
      assert.equal(h.session.status, "done", h.session.error);
      assert.equal(h.messages.at(-2).isError, !ok);
      if (text === "testCount")
        assert.equal(
          JSON.parse(h.messages.at(-2).content[0].text).label,
          "checked",
        );
    }
    assert.equal(readFileSync(join(root, "sample.txt"), "utf8"), "hello");
    await api("update", { id, permission: "read" });
    await api("prompt", { id, text: "hidden" });
    const h = await wait(id);
    assert.equal(h.session.status, "done", h.session.error);
    assert.ok(
      !calls
        .at(-1)
        .tools.some((t) =>
          ["pi__textstats__count", "write", "edit", "bash", "pwsh"].includes(
            t.function.name,
          ),
        ),
    );
  },
);
test(
  "OpenCode supports chat without tools and cancels a pending model",
  { skip: !oc },
  async (t) => {
    const { api, id, wait, calls } = await setup(t, { PI_OPENCODE_BIN: oc });
    await api("update", {
      id,
      backend: "opencode",
      profile: "chat",
      permission: "read",
    });
    await api("prompt", { id, text: "hi" });
    const h = await wait(id);
    assert.equal(h.session.status, "done", h.session.error);
    assert.ok(!calls[0].tools?.length);
    await api("prompt", { id, text: "wait" });
    for (let i = 0; i < 200 && calls.length < 2; i++) await delay(60);
    assert.equal(calls.length, 2);
    await api("stop", { id });
    assert.equal((await wait(id)).session.status, "aborted");
  },
);
test(
  "OpenCode rejects calls outside the current tool list, then handles queued follow-ups",
  { skip: !oc },
  async (t) => {
    const { api, id, wait, root, calls } = await setup(t, {
      PI_OPENCODE_BIN: oc,
    });
    await api("update", { id, backend: "opencode", permission: "read" });
    await api("prompt", { id, text: "change" });
    const bad = await wait(id);
    assert.equal(bad.session.status, "error");
    assert.match(bad.session.error, /不可用的工具 write/);
    assert.equal(existsSync(join(root, "sample.txt")), false);
    assert.equal((await api("state")).approvals.length, 0);
    await api("prompt", { id, text: "slow-reader" });
    for (let i = 0; i < 200 && calls.length < 2; i++) await delay(50);
    assert.equal(calls.length, 2);
    await api("prompt", { id, text: "next message" });
    const h = await wait(id);
    assert.equal(h.session.status, "done", h.session.error);
    assert.equal(calls.length, 3);
    assert.ok(
      JSON.stringify(calls.at(-1).messages.at(-1)).includes("next message"),
    );
  },
);
test(
  "OpenCode automation runs with the selected backend and respects existing destinations",
  { skip: !oc },
  async (t) => {
    const { api, id } = await setup(t, { PI_OPENCODE_BIN: oc });
    const input = {
      name: "read",
      model: "mock",
      space: "default",
      interval: 5,
      prompt: "readZero",
      backend: "opencode",
    };
    const linked = await api("task", {
      ...input,
      target: "this_session",
      targetSession: id,
    });
    assert.equal(linked.backend, "pi");
    const task = await api("task", { ...input, target: "new_once" });
    await api("taskAction", { id: task.id, action: "run" });
    let record: Task;
    for (let i = 0; i < 250; i++) {
      record = (await api("state")).tasks.find((a: Task) => a.id === task.id);
      if (!record.running && record.last) break;
      await delay(60);
    }
    assert.equal(record.receipts?.[0]?.status, "done", record.error);
    const h = await api("history", { id: record.targetSession });
    assert.equal(h.session.backend, "opencode");
    assert.equal(h.messages[2].toolName, "read");
    const edited = await api("task", {
      ...input,
      target: "new_once",
      id: record.id,
      backend: "pi",
    });
    assert.equal(edited.targetSession, undefined);
  },
);
test("a model supplying explicit zero offset and limit reads the first line", async (t) => {
  const { api, id, wait, root } = await setup(t);
  await api("prompt", { id, text: "readZero" });
  const result = await wait(id);
  const tool = result.messages.find(
    (m: { role: string }) => m.role === "toolResult",
  );
  assert.equal(tool.toolName, "read");
  assert.equal(
    tool.content[0].text,
    readFileSync(join(root, "note.txt"), "utf8"),
  );
});
test("device login, revocation and replay", async (t) => {
  const { api, token, url } = await setup(t);
  const login = await fetch(url + "/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const state = () =>
    fetch(url + "/api/state", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: "{}",
    });
  assert.equal((await state()).status, 200);
  const [device] = await api("devices");
  assert.ok(device.id && !JSON.stringify(device).includes(token));
  await api("revoke", { id: device.id });
  assert.equal((await state()).status, 401);
});
test("import selected text branch and feedback without replaying tools", async (t) => {
  const { api } = await setup(t);
  const file = {
    title: "import",
    current_message_id: 2,
    messages: [
      {
        id: 1,
        parent_id: null,
        role: "USER",
        fragments: [{ type: "REQUEST", content: "question" }],
      },
      {
        id: 2,
        parent_id: 1,
        role: "ASSISTANT",
        fragments: [
          { type: "RESPONSE", content: "answer" },
          { type: "TOOL_SEARCH", content: "ignored" },
        ],
      },
      {
        id: 3,
        parent_id: 1,
        role: "ASSISTANT",
        fragments: [{ type: "RESPONSE", content: "other branch" }],
      },
    ],
  };
  const [id] = await api("import", {
    files: [file],
    space: "default",
    model: "mock",
  });
  await api("feedback", { id, index: 1, rating: "good" });
  const h = await api("history", { id });
  assert.equal(h.session.feedback[1].rating, "good");
  assert.equal(h.messages.length, 2);
  assert.equal(h.messages[1].content[0].text, "answer");
  file.messages[0].parent_id = 2;
  await assert.rejects(
    api("import", { files: [file], space: "default", model: "mock" }),
  );
});
test("legacy single dependencies survive migration and server restarts", async (t) => {
  const first = await launch();
  t.after(first.close);
  const session = await first.api("new", { space: "default", team: true });
  await first.close();
  const data = join(first.dir, "data");
  const store = new Store(data, first.root);
  try {
    store.put("sessions", {
      ...session,
      board: [
        {
          id: "old-a",
          title: "第一项",
          dependency: "",
          assignee: "",
          status: "pending",
        },
        {
          id: "old-b",
          title: "第二项",
          dependency: "old-a",
          assignee: "",
          status: "pending",
        },
      ],
    });
  } finally {
    store.db.close();
  }
  const options = { PI_DATA: data, PI_WORKSPACE: first.root };
  const second = await launch(options);
  t.after(second.close);
  const id = session.id;
  const { tasks } = await second.api("team_task_list", { id });
  assert.deepEqual(tasks[1].blockedBy, ["old-a"]);
  assert.equal(tasks[1].ready, false);
  assert.equal(tasks[0].revision, 1);
  for (const [action, revision] of [
    ["claim", 1],
    ["complete", 2],
  ]) {
    await second.api("team_task_update", {
      id,
      task_id: "old-a",
      expected_revision: revision,
      action,
    });
  }
  await second.close();
  const third = await launch(options);
  t.after(third.close);
  const result = await third.api("team_task_list", { id });
  assert.equal(result.tasks[0].revision, 3);
  assert.equal(result.tasks[0].status, "completed");
  assert.equal(result.tasks[1].ready, true);
  assert.deepEqual(result.tasks[1].blockedBy, ["old-a"]);
});

test("team tasks enforce versions, access, ownership and live roots", async (t) => {
  const { api, id, wait, calls } = await setup(t);
  const create = () =>
    api("team_task_create", { id, subject: "核对", description: "验收编号" });
  await assert.rejects(create(), /开启团队/);
  await api("update", { id, team: true });
  const a = await create();
  const child = await api("child", { id, text: "读者" });
  await wait(child.id);
  const tools = calls[0].tools.map((t) => t.function.name);
  for (const name of [
    "team_task_create",
    "team_task_get",
    "team_task_list",
    "team_task_update",
  ])
    assert.ok(tools.includes(name));
  assert.ok(!tools.includes("team_assign") && !tools.includes("write"));
  const change = (who: string, revision: number, action: string, args = {}) =>
    api("team_task_update", {
      id: who,
      task_id: a.id,
      expected_revision: revision,
      action,
      ...args,
    });
  const other = await api("new", { space: "default", team: true });
  await assert.rejects(change(other.id, 1, "claim"), /任务不存在/);
  await assert.rejects(
    change(id, 1, "reassign", { owner: other.id }),
    /本团队/,
  );
  await assert.rejects(
    change(child.id, 1, "edit", { subject: "抢改" }),
    /负责人/,
  );
  await assert.rejects(
    api("board", {
      id: child.id,
      item: { id: a.id, revision: 1, status: "done" },
    }),
    /主会话/,
  );
  const races = await Promise.allSettled([
    change(id, 1, "claim"),
    change(child.id, 1, "claim"),
  ]);
  assert.equal(races.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(
    races.some(
      (r) => r.status === "rejected" && /版本冲突/.test(r.reason.message),
    ),
  );
  await assert.rejects(
    api("board", { id, item: { id: a.id, title: "旧页面" } }),
    /版本冲突/,
  );
  const assigned = await change(id, 2, "reassign", { owner: child.id });
  assert.equal(assigned.owner, child.id);
  await assert.rejects(
    change(child.id, 3, "reassign", { owner: "lead" }),
    /仅主会话/,
  );
  const owned = await api("team_task_list", {
    id,
    owner: child.id,
    status: "in_progress",
  });
  assert.deepEqual(owned.tasks, [assigned]);
  assert.equal(calls.length, 1);
  assert.equal((await change(child.id, 3, "complete")).status, "completed");
  const reopened = await change(id, 4, "reopen");
  assert.equal(reopened.owner, undefined);
  assert.equal(reopened.ready, true);
  assert.equal((await change(child.id, 5, "claim")).owner, child.id);
  assert.equal((await change(child.id, 6, "release")).owner, undefined);
  await api("update", { id, team: false });
  await assert.rejects(change(child.id, 7, "claim"), /开启团队/);
  await api("update", { id, team: true });
  assert.equal((await api("team_task_get", { id, task_id: a.id })).revision, 7);
});

test("multiple blockers, scope hints, pagination and deleted task snapshots", async (t) => {
  const { api, id } = await setup(t);
  await api("update", { id, team: true });
  const create = (
    subject: string,
    write_scopes: string[] = [],
    blocked_by: string[] = [],
  ) =>
    api("team_task_create", {
      id,
      subject,
      description: "验收",
      write_scopes,
      blocked_by,
    });
  const update = (
    task_id: string,
    expected_revision: number,
    action: string,
    args = {},
  ) =>
    api("team_task_update", {
      id,
      task_id,
      expected_revision,
      action,
      ...args,
    });
  const get = (task_id: string) => api("team_task_get", { id, task_id });
  const list = (args = {}) => api("team_task_list", { id, ...args });
  for (const p of [
    "../x",
    "C:/x",
    "./D:/dir",
    "dir//x",
    "/root",
    "a/./b",
    "..\\x",
  ])
    await assert.rejects(create("bad", [p]), /相对路径/);
  const a = await create("A", ["./reports/", "reports"]);
  const b = await create("B", ["reports-v2"]);
  const c = await create("C", ["reports\\status.md"], [a.id, b.id]);
  const d = await create("D", [], [c.id]);
  assert.deepEqual(a.writeScopes, ["reports"]);
  assert.deepEqual(c.writeScopes, ["reports/status.md"]);
  assert.equal(c.ready, false);
  await assert.rejects(create("invalid", [], [a.id, a.id]), /重复/);
  await assert.rejects(create("invalid", [], ["missing"]), /不存在/);
  await assert.rejects(
    update(b.id, 1, "set_dependencies", { blocked_by: [a.id, d.id] }),
    /循环/,
  );
  await assert.rejects(update(a.id, 1, "delete"), /下游/);
  await assert.rejects(update(a.id, 1, "complete"), /进行中/);
  await assert.rejects(update(c.id, 1, "claim"), /阻塞/);
  await assert.rejects(update(c.id, 1, "reassign", { owner: "lead" }), /阻塞/);
  await assert.rejects(list({ owner: "lead", unowned: true }), /同时/);
  for (const args of [
    { limit: 101 },
    { cursor: -1 },
    { ready: 1 },
    { status: "active" },
  ])
    await assert.rejects(list(args));
  const page = await list({ limit: 1, ready: true, unowned: true });
  assert.deepEqual(page, { tasks: [a], nextCursor: 1 });
  assert.deepEqual(await list({ cursor: page.nextCursor, ready: true }), {
    tasks: [b],
  });
  await update(a.id, 1, "claim");
  assert.deepEqual((await get(c.id)).writeScopeWarnings, [
    "write scopes overlap with " + a.id,
  ]);
  assert.deepEqual((await get(b.id)).writeScopeWarnings, []);
  await update(a.id, 2, "complete");
  assert.equal((await get(c.id)).ready, false);
  assert.deepEqual((await get(c.id)).writeScopeWarnings, []);
  await update(b.id, 1, "claim");
  await update(b.id, 2, "complete");
  assert.equal((await get(c.id)).ready, true);
  assert.equal((await get(c.id)).revision, 1);
  await update(c.id, 1, "edit", { write_scopes: [], description: "更新验收" });
  assert.deepEqual((await get(c.id)).writeScopes, []);
  await update(d.id, 1, "set_dependencies", { blocked_by: [] });
  await update(c.id, 2, "delete");
  assert.equal((await get(c.id)).status, "deleted");
  await assert.rejects(update(c.id, 3, "edit", { subject: "复活" }), /已删除/);
  await assert.rejects(create("invalid", [], [c.id]), /不存在/);
  assert.equal((await list()).tasks.length, 3);
});

test("team dependencies, goal rounds and explicit read-only mode", async (t) => {
  const { api, id, calls, wait } = await setup(t);
  await api("update", {
    id,
    team: true,
    goal: "ship",
    goalRounds: 2,
    permission: "read",
  });
  const first = await api("board", { id, item: { title: "part one" } });
  const second = await api("board", {
    id,
    item: { title: "part two", dependency: first.id },
  });
  await assert.rejects(
    api("board", {
      id,
      item: { id: first.id, revision: 1, dependency: second.id },
    }),
    /循环依赖/,
  );
  await assert.rejects(
    api("board", {
      id,
      item: { id: second.id, revision: 1, status: "active" },
    }),
    /阻塞/,
  );
  await api("board", {
    id,
    item: { id: first.id, revision: 1, status: "done" },
  });
  await api("board", {
    id,
    item: { id: second.id, revision: 1, status: "active" },
  });
  await api("prompt", { id, text: "proceed" });
  await wait(id);
  assert.equal(calls.length, 2);
  assert.ok(calls[0].tools.some((t) => t.function.name === "team_tasks"));
  assert.ok(!calls[0].tools.some((t) => t.function.name === "write"));
  await api("update", { id, goalPaused: true });
  await api("prompt", { id, text: "next" });
  await wait(id);
  assert.equal(calls.length, 3);
});
test("access, model credentials, scoped files and stale edits", async (t) => {
  const { api, url } = await setup(t);
  assert.equal((await fetch(url + "/api/state")).status, 401);
  assert.equal((await fetch(url + "/healthz")).status, 200);
  assert.ok(!JSON.stringify(await api("state")).includes("PI_API_KEY"));
  for (const path of ["../demo", "/etc", "a/.git/config", ".env"])
    await assert.rejects(
      api("save", { space: "default", path, original: null, text: "a" }),
    );
  const space = (
    await api("space", { name: "demo", path: "demo", create: true })
  ).id;
  const file = {
    space,
    path: "a.txt",
    original: null as string | null,
    text: "A",
  };
  await api("save", file);
  await assert.rejects(api("save", file));
  assert.equal((await api("read", file)).text, "A");
  assert.deepEqual(await api("find", { space, q: "A" }), ["a.txt:1 A"]);
  await api("file", { ...file, action: "rename", to: "b.txt" });
  await api("file", { space, path: "b.txt", action: "delete" });
  assert.deepEqual(await api("files", { space }), []);
});
for (const ok of [false, true])
  test("Pi write approval " + ok + " + conflict-safe undo", async (t) => {
    const { api, wait, root, calls, id } = await setup(t);
    await api("prompt", { id, text: "change" });
    let r;
    for (let i = 0; i < 80 && !r; i++) {
      r = (await api("state")).approvals[0];
      await delay(40);
    }
    assert.match(r?.detail || "", /hello/);
    const path = join(root, "sample.txt");
    assert.equal(existsSync(path), false);
    await api("answer", { id: r.id, ok });
    const h = await wait(id);
    assert.equal(h.session.status, "done");
    assert.equal(
      h.messages.find((m: { role: string }) => m.role === "toolResult").isError,
      !ok,
    );
    assert.equal(calls.length, 2);
    assert.equal(calls.at(-1).messages.at(-1).role, "tool");
    assert.equal(existsSync(path), ok);
    if (ok) {
      const change = h.changes[0];
      assert.equal(readFileSync(path, "utf8"), "hello");
      writeFileSync(path, "manual");
      await assert.rejects(api("undo", change));
      writeFileSync(path, "hello");
      await api("undo", change);
      assert.equal(existsSync(path), false);
    }
  });
test("per-run Git status includes concurrent edits and skips unchanged dirty files and private paths", async (t) => {
  const { api, id, root, wait } = await setup(t);
  execFileSync("git", ["init", "-q"], { cwd: root, windowsHide: true });
  writeFileSync(join(root, "same.txt"), "original");
  await api("prompt", { id, text: "change" });
  let request;
  for (let i = 0; i < 100 && !request; i++) {
    request = (await api("state")).approvals[0];
    await delay(40);
  }
  assert.ok(request);
  writeFileSync(join(root, "note.txt"), "external change");
  writeFileSync(join(root, ".env"), "fixture");
  await api("answer", { id: request.id, ok: true });
  const h = await wait(id);
  assert.deepEqual(h.session.gitChanges, [
    { path: "note.txt", status: "modified" },
    { path: "sample.txt", status: "added" },
  ]);
  await api("prompt", { id, text: "next" });
  assert.deepEqual((await wait(id)).session.gitChanges, []);
});
test("read-only planning, idempotent prompt, session fork, search and compact", async (t) => {
  const { api, id, wait, calls } = await setup(t);
  await api("update", { id, mode: "plan" });
  const q = { id, text: "find-this", requestId: "run1" };
  await api("prompt", q);
  await wait(id);
  await api("prompt", q);
  assert.equal(calls.length, 1);
  assert.ok(
    !calls[0].tools.some((t) =>
      ["write", "bash", "pwsh", "edit", "subagent"].includes(t.function.name),
    ),
  );
  assert.deepEqual(await api("search", { q: "find-this" }), [id]);
  const copy = await api("fork", { id });
  await api("compact", { id });
  assert.equal((await api("history", { id })).session.cut, 2);
  await api("truncate", { id, index: 0 });
  assert.equal((await api("history", copy)).messages.length, 2);
});
test("cancellation interrupts a stalled model", async (t) => {
  const { api, id, wait } = await setup(t);
  await api("prompt", { id, text: "wait" });
  await delay(250);
  await api("stop", { id });
  assert.equal((await wait(id)).session.status, "aborted");
});
for (const useOC of [false, true])
  test(
    (useOC ? "OpenCode" : "Pi") +
      " background command approval, owner wake, tool collection and no second notice",
    { skip: useOC && !oc },
    async (t) => {
      const { api, id, wait, calls } = await setup(
        t,
        useOC ? { PI_OPENCODE_BIN: oc } : {},
      );
      if (useOC) await api("update", { id, backend: "opencode" });
      await api("prompt", { id, text: "testBackground" });
      let req;
      for (let i = 0; i < 500 && !req; i++) {
        req = (await api("state")).approvals[0];
        await delay(30);
      }
      assert.equal(req?.kind, "后台执行命令");
      await api("answer", { id: req.id, ok: true });
      for (let i = 0; i < 400 && calls.length < 4; i++) await delay(50);
      const history = await wait(id);
      assert.equal(history.session.status, "done");
      assert.equal(calls.length, 4);
      assert.equal(
        history.messages.filter((m: { role: string }) => m.role === "user")
          .length,
        2,
      );
      const result = history.messages.find(
        (m: { toolName: string }) => m.toolName === "job_output",
      );
      assert.match(result.content[0].text, /NOTICE_VALUE/);
      assert.equal((await api("state")).jobCounts[id].running, 0);
    },
  );
test("async fork returns while its child runs and wait_agent delivers its result once", async (t) => {
  const { api, id, wait, calls } = await setup(t);
  await api("prompt", { id, text: "parent-context" });
  await wait(id);
  await api("prompt", { id, text: "delegate-wait" });
  const history = await wait(id);
  const fork = history.messages.find(
    (m: { role: string; toolName?: string }) =>
      m.role === "toolResult" && m.toolName === "subagent_fork",
  );
  const waited = history.messages.find(
    (m: { role: string; toolName?: string }) =>
      m.role === "toolResult" && m.toolName === "wait_agent",
  );
  assert.ok(
    fork && waited,
    JSON.stringify(
      history.messages.map((m: { role: string; toolName?: string }) => [
        m.role,
        m.toolName,
      ]),
    ),
  );
  const child = JSON.parse(fork.content[0].text);
  assert.equal(child.name, "reader");
  const reply = JSON.parse(waited.content[0].text);
  assert.equal(reply.timedOut, false);
  assert.equal(reply.messages[0].id, child.id);
  assert.equal(reply.messages[0].text, "model-reply");
  const transcript = await api("history", { id: child.id });
  assert.equal(transcript.session.parent, id);
  assert.equal(transcript.session.agentName, "reader");
  assert.equal(transcript.messages[0].content[0].text, "parent-context");
  const childCall = calls.find((c) =>
    JSON.stringify(c.messages.at(-1).content).includes("slow-reader"),
  );
  assert.ok(
    childCall &&
      !childCall.tools.some((x) =>
        ["write", "pwsh", "bash", "subagent"].includes(x.function.name),
      ),
  );
  assert.equal(
    history.messages.filter((m: { role: string }) => m.role === "user").length,
    2,
  );
});
test("child completion wakes only the owner and a named child accepts a follow-up", async (t) => {
  const { api, id, wait } = await setup(t);
  await api("prompt", { id, text: "delegate-notify" });
  const first = await wait(id);
  const child = JSON.parse(
    first.messages.find(
      (m: { role: string; toolName?: string }) =>
        m.role === "toolResult" && m.toolName === "subagent",
    ).content[0].text,
  );
  assert.equal(
    (await api("history", { id: child.id })).session.status,
    "running",
  );
  const notified = await wait(
    id,
    (h) =>
      h.session.status === "done" &&
      h.messages.filter((m) => m.role === "user").length === 2,
  );
  assert.match(JSON.stringify(notified.messages.at(-2)), /子会话报告/);
  const other = await api("new", { space: "default" });
  await api("prompt", { id: other.id, text: "resume-agent" });
  const denied = await wait(other.id);
  assert.ok(
    denied.messages.find(
      (m: { role: string; toolName?: string }) =>
        m.role === "toolResult" && m.toolName === "send_message",
    ).isError,
  );
  await api("prompt", { id, text: "resume-agent" });
  const next = await wait(
    id,
    (h) =>
      h.session.status === "done" &&
      h.messages.filter((m) => m.role === "user").length === 4,
  );
  assert.match(JSON.stringify(next.messages.at(-2)), /子会话报告/);
  assert.equal((await api("history", { id: child.id })).messages.length, 4);
});
test("cron and manual task run", async (t) => {
  const { api } = await setup(t);
  assert.equal(
    nextTime({ cron: "0 9 * * *" }, Date.parse("2025-01-01T00:00Z")),
    Date.parse("2025-01-01T01:00Z"),
  );
  const task = await api("task", {
    name: "heartbeat",
    model: "mock",
    space: "default",
    interval: 5,
    prompt: "check",
  });
  await api("taskAction", { id: task.id, action: "toggle" });
  await api("taskAction", { id: task.id, action: "run" });
  let record;
  for (let i = 0; i < 100; i++) {
    record = (await api("state")).tasks[0];
    if (!record.running) break;
    await delay(60);
  }
  assert.equal(record.state, "paused");
  assert.equal(
    (await api("history", { id: record.session })).session.status,
    "done",
  );
});
test("workflow handoff persists results and isolates children", async (t) => {
  const { api, id, wait, calls } = await setup(t);
  await api("workflow", { id, steps: ["prepare", "review"] });
  const { session } = await wait(id);
  assert.equal(session.status, "done");
  assert.equal(session.workflow.outputs.length, 2);
  assert.match(JSON.stringify(calls[1].messages.at(-1)), /model-reply/);
  const child = session.workflow.outputs[1].id;
  const h = await api("history", { id: child });
  assert.equal(h.session.parent, id);
  assert.equal(h.session.mode, "plan");
  await assert.rejects(api("child", { id: child, text: "nest" }));
  assert.ok(!calls[1].tools.some((t) => t.function.name === "write"));
});
test("checklist, model key isolation and session recovery", async (t) => {
  const { api, id } = await setup(t);
  const copy = await api("new", {
    space: "default",
    goal: "build",
    todos: [{ text: "test", done: false }],
  });
  assert.equal((await api("history", copy)).session.goal, "build");
  await api("model", {
    id: "secure",
    endpoint: "https://example.org/v1",
    key: "test-value-not-for-ui",
  });
  assert.ok(
    !JSON.stringify(await api("state")).includes("test-value-not-for-ui"),
  );
  await api("model", { id: "secure", endpoint: "https://example.com/v1" });
  assert.equal(
    (await api("state")).models.find((m: { id: string }) => m.id === "secure")
      .secured,
    false,
  );
  await api("update", { id, archived: true, pin: true });
  assert.equal((await api("history", { id })).session.archived, true);
});
test("restart keeps session history, models and workspace", async (t) => {
  const app = await setup(t);
  const { id } = app;
  await app.api("prompt", { id, text: "recover" });
  await app.wait(id);
  await app.close();
  const next = await launch({
    PI_DATA: join(app.dir, "data"),
    PI_WORKSPACE: app.root,
  });
  t.after(() => next.close());
  const h = await next.api("history", { id });
  assert.equal(h.messages.at(-1).content[0].text, "model-reply");
  assert.equal(h.session.model, "mock");
  const file = await next.api("read", { space: "default", path: "note.txt" });
  assert.equal(file.text, readFileSync(join(app.root, "note.txt"), "utf8"));
});
test("MCP stdio discovery + background jobs", async (t) => {
  const { api } = await setup(t);
  const code =
    "require('readline').createInterface({input:process.stdin}).on('line',s=>{const m=JSON.parse(s); if(m.id)console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{tools:[{name:'ping'}]}}))})";
  const p = await api("plugin", {
    name: "demo",
    type: "mcp",
    command: process.execPath,
    args: ["-e", code],
  });
  assert.deepEqual(
    await api("pluginAction", { id: p.id, action: "probe", space: "default" }),
    ["ping"],
  );
  await api("pluginAction", { id: p.id, action: "remove" });
  const { id } = await api("job", { space: "default", command: "echo PI_JOB" });
  let j;
  for (let i = 0; i < 100; i++) {
    j = (await api("jobs", { space: "default" })).find(
      (x: { id: string }) => x.id === id,
    );
    if (j.code !== null) break;
    await delay(60);
  }
  assert.match(j.output, /PI_JOB/);
});
test("web search settings survive general preferences and constrain model tools", async (t) => {
  const { api, id, calls, wait } = await setup(t);
  await assert.rejects(api("searchSettings", { searchCount: 51 }));
  await assert.rejects(
    api("searchSettings", {
      searchUrl: "https://example.org/search?key=secret",
    }),
  );
  await api("searchSettings", {
    searchUrl: "http://127.0.0.1:8888/search",
    searchLimit: 1,
    fetchEnabled: false,
  });
  await api("settings", { steps: 6 });
  await api("prompt", { id, text: "check web tools" });
  const result = await wait(id);
  assert.ok(result.messages.at(-1).durationMs >= 0);
  const exposed = () => calls.at(-1).tools.map((t) => t.function.name);
  assert.ok(exposed().includes("web_search"));
  assert.ok(!exposed().includes("web_fetch"));
  await api("searchSettings", { searchEnabled: false });
  assert.equal((await api("state")).settings.steps, 6);
  await api("prompt", { id, text: "check disabled tools" });
  await wait(id);
  assert.ok(!exposed().includes("web_search"));
  assert.ok(exposed().includes("web_fetch"));
});
test("preset changes expose distinct capabilities and never bypass planning", async (t) => {
  const { api, id, calls, wait } = await setup(t);
  await api("settings", { defaultProfile: "chat", steps: 4 });
  assert.equal((await api("new", { space: "default" })).profile, "chat");
  for (const [profile, wanted, excluded] of [
    ["chat", "web_fetch", "read"],
    ["minimal", "read", "web_fetch"],
    ["batch", "batch_read", "create_extension"],
    ["extensions", "create_extension", "batch_read"],
    ["standard", "plugin_list", "create_extension"],
  ]) {
    await api("update", { id, profile });
    await api("prompt", { id, text: profile });
    await wait(id);
    const names = calls.at(-1).tools.map((x) => x.function.name);
    assert.ok(names.includes(wanted), profile + " " + names.join(","));
    assert.ok(!names.includes(excluded));
  }
  await api("update", { id, profile: "extensions", mode: "plan" });
  await api("prompt", { id, text: "plan" });
  await wait(id);
  assert.ok(
    !calls
      .at(-1)
      .tools.some((x) =>
        ["create_extension", "plugin_install", "write"].includes(
          x.function.name,
        ),
      ),
  );
  await assert.rejects(api("update", { id, profile: "invalid" }));
});
test("Pi exposes configured extensions only in eligible sessions and revokes stale approvals", async (t) => {
  const { api, id, calls, wait } = await setup(t);
  const state: import("../shared/types.ts").State = await api("state");
  const p = state.extensions.find((x) => x.id === "textstats");
  const change = { id: p.id, revision: p.revision };
  const hasTool = (name: string) =>
    calls.at(-1).tools.some((t) => t.function.name === name);
  const name = "pi__textstats__count";
  const prompt = async (text: string) => {
    await api("prompt", { id, text });
    return wait(id);
  };
  await prompt("before enabling");
  assert.equal(hasTool(name), false);
  await assert.rejects(
    api("extension", { ...change, action: "enable", profiles: ["chat"] }),
  );
  await api("extension", {
    ...change,
    action: "enable",
    profiles: ["standard"],
    config: { label: "示例", includeSpaces: true },
  });
  for (const option of [
    { profile: "batch" },
    { profile: "minimal" },
    { profile: "chat" },
    { profile: "standard", mode: "plan" },
    { mode: "normal", permission: "read" },
  ]) {
    await api("update", { id, ...option });
    await prompt("hidden");
    assert.equal(hasTool(name), false);
    assert.ok(!JSON.stringify(calls.at(-1).messages[0]).includes(name));
  }
  await api("update", { id, permission: "full" });
  for (const scenario of ["deny", "allow", "revoke", "manage"]) {
    await api("prompt", {
      id,
      text: scenario === "manage" ? "manageShell" : "testCount",
    });
    let request;
    for (let n = 0; n < 100 && !request; n++) {
      request = (await api("state")).approvals[0];
      if (!request) await delay(40);
    }
    assert.equal(
      request?.kind,
      scenario === "manage" ? "停用插件" : "插件工具 · " + name,
    );
    if (scenario === "revoke")
      await api("extension", { ...change, action: "disable" });
    await api("answer", { id: request.id, ok: scenario !== "deny" });
    const h: import("../shared/types.ts").History = await wait(id);
    assert.equal(h.session.status, "done");
    const result = h.messages.findLast((m) => m.role === "toolResult");
    assert.ok(result?.role === "toolResult");
    assert.equal(!!result.isError, ["deny", "revoke"].includes(scenario));
    if (scenario === "allow") {
      assert.ok(hasTool(name));
      assert.ok(JSON.stringify(calls.at(-1).messages[0]).includes(name));
      assert.deepEqual(JSON.parse(calls.at(-1).messages.at(-1).content), {
        label: "示例",
        characters: 5,
        han: 2,
        lines: 1,
      });
    }
  }
  await prompt("after disabling");
  for (const x of [name, "pwsh", "bash", "job_list", "job_output", "job_kill"])
    assert.equal(hasTool(x), false);
  assert.equal(hasTool("schedule_list"), true);
  await api("extension", {
    id: "shell",
    action: "enable",
    revision: "builtin",
    profiles: ["batch"],
  });
  await prompt("standard");
  assert.equal(hasTool("job_list"), false);
  await api("update", { id, profile: "batch" });
  await prompt("batch");
  assert.equal(hasTool("job_list"), true);
});
test("RRULE respects timezone, finite counts, last business day and invalid frequencies", () => {
  const monthly =
    "DTSTART;TZID=Asia/Shanghai:20250901T080000\nRRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1";
  assert.equal(
    nextTime({ rrule: monthly }, Date.parse("2025-09-02T00:00Z")),
    Date.parse("2025-09-30T00:00Z"),
  );
  const once = "DTSTART:20251001T010000Z\nRRULE:FREQ=DAILY;COUNT=1";
  assert.equal(
    nextTime({ rrule: once }, Date.parse("2025-09-02T00:00Z")),
    Date.parse("2025-10-01T01:00Z"),
  );
  assert.throws(() =>
    nextTime({ rrule: once }, Date.parse("2025-10-01T01:00Z")),
  );
  assert.throws(() => nextTime({ rrule: once.replace("DAILY", "SECONDLY") }));
  assert.throws(() =>
    nextTime({ rrule: once.replace("COUNT=1", "COUNT=1001") }),
  );
  for (const rule of [
    "WEEKLY;BYMONTHDAY=3",
    "DAILY;BYDAY=1TU",
    "MONTHLY;BYYEARDAY=1",
    "YEARLY;BYDAY=1TU;BYWEEKNO=1",
    "DAILY;BYSETPOS=1",
  ]) {
    assert.throws(() =>
      nextTime(
        { rrule: once.replace("DAILY;COUNT=1", rule) },
        Date.parse("2025-09-02T00:00Z"),
      ),
    );
  }
  assert.throws(() => nextTime({ cron: "* * * * * *" }));
});
test("three schedule destinations, two receipts per task and owner deletion guard", async (t) => {
  const { api, id } = await setup(t);
  for (const target of ["this_session", "new_once", "new"]) {
    const task = await api("task", {
      name: "verify deliveries",
      model: "mock",
      space: "default",
      interval: 5,
      prompt: "say ok",
      target,
      targetSession: id,
    });
    let record: Task;
    for (let n = 0; n < 2; n++) {
      await api("taskAction", { id: task.id, action: "run" });
      for (let i = 0; i < 150; i++) {
        record = (await api("state")).tasks.find(
          (a: { id: string }) => a.id === task.id,
        );
        if (!record.running && record.receipts?.length === n + 1) break;
        await delay(40);
      }
    }
    assert.equal(record.receipts.length, 2);
    const [first, second] = record.receipts;
    assert.equal(first.status, "done");
    assert.equal(first.session === second.session, target !== "new");
    assert.equal(first.session === id, target === "this_session");
    if (target !== "new")
      await assert.rejects(api("remove", { id: first.session }), /自动化/);
    await api("taskAction", { id: task.id, action: "remove" });
  }
});
test("automatic due delivery waits for busy session and enforces ask even on a full session", async (t) => {
  const { api, id, wait } = await setup(t);
  await api("update", { id, permission: "full" });
  await api("prompt", { id, text: "wait" });
  await delay(200);
  const task = await api("task", {
    name: "held",
    space: "default",
    model: "mock",
    at: Date.now() + 450,
    target: "this_session",
    targetSession: id,
    prompt: "change",
  });
  await assert.rejects(
    api("taskAction", { id: task.id, action: "run" }),
    /正在执行/,
  );
  await delay(2300);
  assert.equal((await api("state")).tasks[0].state, "on");
  await api("stop", { id });
  await wait(id);
  let approval;
  for (let n = 0; n < 160 && !approval; n++) {
    approval = (await api("state")).approvals[0];
    await delay(50);
  }
  assert.equal(approval.sid, id);
  await api("answer", { id: approval.id, ok: false });
  await wait(id);
  const state = await api("state");
  assert.equal(state.tasks[0].state, "ended");
  assert.equal(state.tasks[0].receipts.length, 1);
  assert.equal(
    state.sessions.find((x: { id: string }) => x.id === id).permission,
    "full",
  );
});

for (const backend of ["pi", "opencode"] as const)
  test(
    (backend === "pi" ? "Pi" : "OpenCode") +
      " enforces a single model step without losing its tool result",
    { skip: backend === "opencode" && !oc },
    async (t) => {
      const { api, id, wait, calls } = await setup(
        t,
        backend === "pi" ? {} : { PI_OPENCODE_BIN: oc },
      );
      await api("settings", { steps: 1 });
      await api("update", { id, backend });
      await api("prompt", { id, text: "readZero" });
      const h: import("../shared/types.ts").History = await wait(id);
      assert.equal(h.session.status, "error");
      assert.match(h.session.error, /最大步骤数/);
      assert.equal(h.session.steps, 1);
      assert.equal(calls.length, 1);
      assert.equal(
        h.messages.filter(
          (m) => m.role === "toolResult" && m.toolName === "read",
        ).length,
        1,
      );
      await api("prompt", { id, text: "next round" });
      const next = await wait(id);
      assert.equal(next.session.status, "done", next.session.error);
      assert.equal(calls.length, 2);
      assert.equal(
        calls[1].messages.filter((m) => m.role === "tool").length,
        1,
      );
    },
  );
