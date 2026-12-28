import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import type { Message, ToolCall } from "@earendil-works/pi-ai";
import { Store } from "../server/store.ts";
import { Engine } from "../server/engine.ts";
import { createApi } from "../server/api/index.ts";
import { safeHistory } from "../server/context.ts";
import { backend, listBackends } from "../server/backends.ts";

function setup(t: TestContext) {
  const parent = resolve(tmpdir()),
    dir = mkdtempSync(join(parent, "pi-runtime-"));
  const db = new Store(join(dir, "data"), join(dir, "workspace"));
  const events: string[] = [];
  const engine = new Engine(db, (name) => events.push(name));
  t.after(async () => {
    await engine.shutdown();
    db.db.close();
    if (dirname(dir) === parent)
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const model = {
    id: "example",
    context: 8192,
    endpoint: "http://127.0.0.1:1",
    key: "placeholder",
  };
  db.put("models", model);
  const session = engine.create({ space: "default", model: model.id });
  return { db, engine, api: createApi(engine), session, model, events };
}

test("shutdown drains a starting turn before database teardown", async (t) => {
  const { engine, session, events } = setup(t);
  const pending = engine.run(session.id, {
    text: "cancel before first request",
  });
  assert.equal(engine.isRunning(session.id), true);
  await engine.shutdown();
  assert.equal(engine.isRunning(session.id), false);
  await pending;
  assert.equal(engine.session(session.id).status, "aborted");
  assert.equal(events.filter((e) => e === "finished").length, 1);
  await assert.rejects(engine.run(session.id, { text: "retry" }), /正在关闭/);
});

test("a failed startup releases the session and emits exactly one finish", async (t) => {
  const { db, engine, session, model, events, api } = setup(t);
  const { id } = session;
  db.del("models", model.id);
  await engine.run(id, { text: "recoverable" });
  assert.equal(engine.isRunning(id), false);
  assert.equal(engine.session(id).status, "error");
  assert.match(engine.session(id).error, /models/);
  assert.equal(events.filter((x) => x === "finished").length, 1);
  db.put("models", model);
  await api("update", { id, permission: "read" });
  assert.equal(engine.session(id).permission, "read");
});

test("direct commands reject invalid input before starting a turn or flipping a schedule", async (t) => {
  const { api, db, session, engine } = setup(t);
  const { id } = session;
  for (const op of ["constructor", "__proto__", "toString", "bad"])
    await assert.rejects(api(op, {}), /未知接口/);
  for (const data of [null, [], 1] as const)
    await assert.rejects(api("state", data), /JSON/);
  for (const extra of [
    { steer: "false" },
    { requestId: 34 },
    { images: ["not an image"] },
  ]) {
    await assert.rejects(
      api("prompt", { id, text: "test", ...extra }),
      /无效|不支持/,
    );
  }
  assert.equal(engine.session(id).status, "idle");
  const task = engine.automation.save({
    name: "verify",
    space: "default",
    model: session.model,
    prompt: "test",
    interval: 5,
  });
  await assert.rejects(
    api("taskAction", { id: task.id, action: "typo" }),
    /未知/,
  );
  assert.equal(db.get("tasks", task.id).state, "on");
  const state = await api("state", {});
  assert.ok(!JSON.stringify(state).includes("placeholder"));
  assert.equal(backend(undefined), "pi");
  for (const b of listBackends().filter((b) => b.enabled))
    assert.equal(backend(b.id), b.id);
  assert.throws(() => backend("constructor"), /未知执行后端/);
});

test("change summaries and deletion stay scoped to the selected session", async (t) => {
  const { db, session, api } = setup(t);
  for (const sid of [session.id, "other"]) {
    db.put("changes", {
      id: sid,
      sid,
      path: "note.txt",
      before: "A",
      after: "B",
      patch: "patch",
      time: 1,
    });
  }
  const rows = db.changeSummaries(session.id);
  assert.deepEqual(rows, [
    {
      id: session.id,
      sid: session.id,
      path: "note.txt",
      patch: "patch",
      time: 1,
    },
  ]);
  assert.equal(db.get("changes", session.id).after, "B");
  await api("remove", { id: session.id });
  assert.equal(db.changeSummaries(session.id).length, 0);
  assert.equal(db.get("changes", "other").before, "A");
});

test("cancelling approval releases the pending callback, even if an answer arrives late", async (t) => {
  const { engine, session } = setup(t);
  const controller = new AbortController();
  const prompt = engine.approvals.ask(
    session,
    "write",
    "detail",
    controller.signal,
  );
  const [item] = engine.approvals.list();
  assert.ok(!("finish" in item));
  controller.abort();
  await assert.rejects(prompt, /取消/);
  assert.deepEqual(engine.approvals.list(), []);
  assert.throws(() => engine.approvals.answer(item.id, true), /请求已结束/);
});

test("history pairs calls inside their own assistant turn even if IDs are reused", () => {
  const call = (id: string): ToolCall => ({
    id,
    name: "read",
    type: "toolCall",
    arguments: {},
  });
  const reply = (...ids: string[]): Message => ({
    role: "assistant",
    api: "openai-completions",
    provider: "test",
    model: "test",
    timestamp: 1,
    stopReason: "toolUse",
    content: ids.map(call),
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
  });
  const result = (id: string): Message => ({
    role: "toolResult",
    content: [{ type: "text", text: "ok" }],
    toolCallId: id,
    toolName: "read",
    isError: false,
    timestamp: 2,
  });
  const question: Message = { role: "user", content: "retry", timestamp: 3 };
  const valid = reply("a", "b");
  const transcript = [
    result("x"),
    reply("a", "b"),
    result("a"),
    question,
    valid,
    result("b"),
    result("a"),
    result("a"),
    reply("a"),
  ];
  assert.deepEqual(safeHistory(transcript), [
    question,
    valid,
    result("b"),
    result("a"),
  ]);
  assert.equal(transcript.length, 9);
});
