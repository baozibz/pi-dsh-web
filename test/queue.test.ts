import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Backend, QueuedPrompt } from "../shared/types.ts";
import { sessionCommands } from "../server/api/sessions.ts";
import { Engine } from "../server/engine.ts";
import { Store, textOf } from "../server/store.ts";

// Hold each model response until the test explicitly releases it. This gives
// both backends the same interleaving without relying on CLI startup speed.
async function setup(t: TestContext, backend: Backend = "pi") {
  const parent = resolve(tmpdir());
  const root = mkdtempSync(join(parent, "pi-queue-"));
  const db = new Store(join(root, "data"), join(root, "workspace"));
  const calls: PromiseWithResolvers<ServerResponse>[] = [];
  const call = (n: number) =>
    (calls[n] ??= Promise.withResolvers<ServerResponse>());
  let count = 0;
  const server = createServer((req, res) => {
    req.resume();
    call(count++).resolve(res);
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  db.put("models", {
    id: "fixture",
    context: 32768,
    endpoint: "http://127.0.0.1:" + address.port + "/v1",
    key: "placeholder",
  });
  const snapshots: QueuedPrompt[][] = [];
  const finished = new EventEmitter();
  const done = (sid: string) => once(finished, sid);
  const engine = new Engine(db, (name, data) => {
    if ("queue" in data && data.queue) snapshots.push(data.queue);
    if (name === "finished" && "sid" in data) finished.emit(data.sid);
  });
  t.after(async () => {
    await engine.shutdown();
    server.closeAllConnections();
    server.close();
    db.db.close();
    if (dirname(root) === parent)
      rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const session = engine.create({
    space: "default",
    model: "fixture",
    backend,
    permission: "ask",
  });
  async function reply(n: number) {
    const res = await call(n).promise;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const finish_reason of [null, "stop"]) {
      const delta = finish_reason ? {} : { role: "assistant", content: "ok" };
      const chunk = {
        object: "chat.completion.chunk",
        id: "fixture",
        model: "fixture",
        choices: [{ index: 0, delta, finish_reason }],
      };
      res.write("data: " + JSON.stringify(chunk) + "\n\n");
    }
    res.end("data: [DONE]\n\n");
  }
  const api = sessionCommands(engine);
  const history = () => api.history({ id: session.id });
  return { db, engine, api, session, history, snapshots, call, reply, done };
}

for (const backend of ["pi", "opencode"] as const)
  test(
    (backend === "opencode" ? "OpenCode" : "Pi") +
      " deduplicates retries and restores the ordered queue on reconnect",
    {
      skip: backend === "opencode" && !process.env.PI_OPENCODE_BIN,
      timeout: 45000,
    },
    async (t) => {
      const { db, engine, api, session, history, snapshots, call, reply } =
        await setup(t, backend);
      const { id } = session;
      const start = { id, text: "start", requestId: "initial" };
      const run = engine.run(id, start);
      await call(0).promise;
      await api.prompt(start);
      const first = { id, text: "same", requestId: "first" };
      const steer = { id, text: "same", requestId: "steer", steer: true };
      const last = { id, text: "a".repeat(238) + "🚀 tail", requestId: "last" };
      for (const input of [first, steer, last]) {
        await api.prompt(input);
        await api.prompt(input);
      }
      const ids = (rows: QueuedPrompt[]) => rows.map((p) => p.requestId);
      assert.deepEqual(ids(history().queue), ["steer", "first", "last"]);
      assert.equal(history().queue[0].steer, true);
      assert.equal(history().queue[2].text, "a".repeat(238) + "…");
      assert.deepEqual(history().queue, snapshots.at(-1));
      assert.deepEqual(engine.queue("other"), []);
      for (const n of [0, 1, 2]) {
        await reply(n);
        await call(n + 1).promise;
        assert.deepEqual(history().queue, snapshots.at(-1));
        await api.prompt(steer);
      }
      await reply(3);
      await run;
      assert.equal(history().session.status, "done", history().session.error);
      assert.deepEqual(snapshots.map(ids), [
        ["first"],
        ["steer", "first"],
        ["steer", "first", "last"],
        ["first", "last"],
        ["last"],
        [],
      ]);
      assert.deepEqual(
        history()
          .messages.filter((m) => m.role === "user")
          .map(textOf),
        ["start", "same", "same", last.text],
      );
      await engine.shutdown();
      const restarted = new Engine(db, () => {});
      try {
        for (const input of [first, steer, last, start]) {
          await sessionCommands(restarted).prompt(input);
          assert.equal(restarted.isRunning(id), false);
        }
      } finally {
        await restarted.shutdown();
      }
      await api.remove({ id });
      assert.deepEqual(db.recentPromptIds(id), []);
    },
  );

test(
  "rejected, cancelled and failed pending prompts remain retryable",
  { timeout: 10000 },
  async (t) => {
    const { engine, api, session, history, call, reply } = await setup(t);
    const { id } = session;
    const first = engine.run(id, { text: "start" });
    await call(0).promise;
    const input = { id, text: "retry", requestId: "retry" };
    await assert.rejects(
      async () =>
        api.prompt({
          ...input,
          images: [{ type: "image", mimeType: "image/png", data: "AA==" }],
        }),
      /附件不可排队/,
    );
    await api.prompt(input);
    for (let n = 0; n < 2; n++)
      await api.prompt({ id, text: "x".repeat(100000) });
    await assert.rejects(
      async () => api.prompt({ id, text: "x".repeat(100000) }),
      /排队消息过多/,
    );
    assert.equal(history().queue.length, 3);
    engine.abort(id);
    assert.deepEqual(history().queue, []);
    await first;
    assert.equal(history().session.status, "aborted");
    const second = engine.run(id, { text: "schedule" }, "schedule");
    const res = await call(1).promise;
    await api.prompt(input);
    assert.equal(history().queue.length, 1);
    res.writeHead(400).end("invalid request");
    await second;
    assert.equal(history().session.status, "error");
    assert.deepEqual(history().queue, []);
    const retry = engine.run(id, input);
    await reply(2);
    await retry;
    assert.equal(history().session.status, "done");
  },
);

test(
  "a child report arriving during a workflow wakes the parent after completion",
  { timeout: 10000 },
  async (t) => {
    const { engine, session, history, call, reply, done } = await setup(t);
    const child = engine.children.start(session, { prompt: "delegate" }, false);
    await call(0).promise;
    engine.startWorkflow(session, ["review"]);
    await call(1).promise;
    const childDone = done(child.id);
    await reply(0);
    await childDone;
    assert.equal(history().session.status, "running");
    await reply(1);
    await call(2).promise;
    assert.equal(history().session.workflow.outputs.length, 1);
    const users = history().messages.filter((m) => m.role === "user");
    assert.equal(users.length, 1);
    assert.match(textOf(users[0]), /子会话报告/);
    assert.deepEqual(engine.children.take(session.id), []);
    const wakeDone = done(session.id);
    await reply(2);
    await wakeDone;
    assert.equal(history().session.status, "done");
  },
);

test(
  "step exhaustion reports skipped prompts without reserving their IDs",
  { timeout: 10000 },
  async (t) => {
    const { db, engine, api, session, history, call, reply } = await setup(t);
    const { id } = session;
    db.put("settings", { id: "global", steps: 1 });
    const run = engine.run(id, { text: "first" });
    await call(0).promise;
    const queued = { id, text: "second", requestId: "skipped" };
    await api.prompt(queued);
    await reply(0);
    await run;
    assert.equal(history().session.status, "error");
    assert.match(history().session.error, /排队消息未执行/);
    assert.deepEqual(history().queue, []);
    const retry = engine.run(id, queued);
    await reply(1);
    await retry;
    assert.equal(history().session.status, "done");
  },
);

test("prompt IDs and messages commit together and stay scoped to a session", async (t) => {
  const { db, session, api } = await setup(t);
  const { id } = session;
  for (const requestId of [" ", "x".repeat(129)])
    assert.throws(() => api.prompt({ id, text: "x", requestId }), /请求标识/);
  db.db.exec(`
    CREATE TRIGGER fail_receipt BEFORE INSERT ON records
    WHEN NEW.kind = 'promptRequests'
    BEGIN SELECT RAISE(ABORT, 'receipt unavailable'); END
  `);
  const message = {
    role: "user",
    content: "example",
    timestamp: Date.now(),
  } as const;
  assert.throws(() => db.append(id, message, "1"), /receipt unavailable/);
  assert.deepEqual(db.history(id), []);
  db.db.exec("DROP TRIGGER fail_receipt");
  for (let i = 0; i < 65; i++) db.append(id, message, String(i));
  assert.equal(db.recentPromptIds(id).length, 64);
  assert.equal(db.recentPromptIds(id)[0], "1");
  assert.deepEqual(db.recentPromptIds("other"), []);
});
