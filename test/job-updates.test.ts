import assert from "node:assert/strict";
import { once } from "node:events";
import { tmpdir } from "node:os";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Jobs } from "../server/jobs.ts";
import type { JobUpdate } from "../shared/types.ts";
import { launch } from "./harness.ts";

const win = process.platform === "win32";
const space = "default";
const sid = "session-a";

test("job updates reset invalid cursors at a complete character without consuming model output or notices", async (t) => {
  const jobs = new Jobs();
  t.after(() => jobs.shutdown());
  jobs.outputLimit = 8;
  const cmd = win
    ? "[Console]::OutputEncoding=[Text.UTF8Encoding]::new(0);[Console]::Write('12🧪中文ab🌐z')"
    : "printf %s '12🧪中文ab🌐z'";
  const job = jobs.start(tmpdir(), space, cmd, {
    sid,
    model: true,
    label: "测试",
  });
  const { id } = job.info;
  await once(job.child, "close");
  const [full] = jobs.updates(space, sid);
  assert.equal(full.info.status, "completed");
  assert.equal(full.info.dropped, 4);
  assert.equal(full.from, 4);
  assert.equal(full.text, "中文ab🌐z");
  assert.ok(!("command" in full.info));
  assert.equal(jobs.list(space, sid)[0].command, cmd);
  for (const from of [0, 3, 4, 4.5, 9, 12, Number.NaN]) {
    assert.deepEqual(jobs.updates(space, sid, { [id]: from }), [full]);
  }
  assert.deepEqual(jobs.updates(space, sid, { [id]: 8 }), [
    { ...full, from: 8, text: "🌐z" },
  ]);
  const end = full.from + full.text.length;
  assert.deepEqual(jobs.updates(space, sid, { [id]: end }), [
    { ...full, from: end, text: "" },
  ]);
  assert.equal(jobs.pendingNotice(sid), true);
  const model = await jobs.read(id, space, sid);
  assert.equal(model.gap, true);
  assert.equal(model.text, full.text);
  assert.equal(jobs.pendingNotice(sid), false);
  assert.deepEqual(jobs.updates(space, sid), [full]);
  assert.equal((await jobs.read(id, space, sid)).text, "");
});

test("job eviction wakes the previous owner and foreground jobs stay hidden", async (t) => {
  const jobs = new Jobs();
  t.after(() => jobs.shutdown());
  jobs.historyLimit = 1;
  const notifications: string[] = [];
  jobs.notify = (workspace, owner) =>
    notifications.push(workspace + "/" + owner);
  const hidden = jobs.execute(
    tmpdir(),
    space,
    sid,
    "echo hidden",
    { background: false, allowPromotion: false },
    new AbortController().signal,
  );
  assert.deepEqual(jobs.updates(space, sid), []);
  await hidden;
  const old = jobs.start(tmpdir(), space, "echo old", { sid });
  await once(old.child, "close");
  await delay(160);
  notifications.length = 0;
  const next = jobs.start(tmpdir(), space, "echo new", { sid: "other" });
  await once(next.child, "close");
  await delay(160);
  assert.ok(notifications.includes(space + "/" + sid));
  assert.deepEqual(jobs.updates(space, sid), []);
  assert.equal(jobs.updates(space, "other")[0].info.id, next.info.id);
});

test("jobUpdates HTTP returns scoped newest-first rows and sends only new output", async (t) => {
  const app = await launch();
  t.after(app.close);
  const { api } = app;
  const a = await api("new", { space });
  const b = await api("new", { space });
  const scope = { space, sid: a.id };
  const command = win
    ? "[Console]::Write('0' * 48000 + 'END')"
    : "printf '%048000dEND' 0";
  const first = await api("job", { ...scope, command });
  const second = await api("job", { ...scope, command });
  const cursors = { [first.id]: 48000, [second.id]: 48003 };
  assert.deepEqual(await api("jobUpdates", { space, sid: b.id, cursors }), []);
  assert.deepEqual(await api("jobUpdates", { space, cursors }), []);
  await assert.rejects(
    api("jobUpdates", { ...scope, space: "other", cursors }),
  );
  let updates: JobUpdate[];
  for (let i = 0; i < 160; i++) {
    updates = await api("jobUpdates", { ...scope, cursors });
    if (updates.every(({ info }) => info.code !== null)) break;
    await delay(50);
  }
  assert.deepEqual(
    updates.map(({ info, from, text }) => [info.id, info.status, from, text]),
    [
      [second.id, "completed", 48003, ""],
      [first.id, "completed", 48000, "END"],
    ],
  );
  const legacy = await api("jobs", scope);
  const initial: JobUpdate[] = await api("jobUpdates", scope);
  assert.equal(initial[0].text, "0".repeat(48000) + "END");
  assert.equal(initial[0].text, legacy[0].output);
  const bytes = (data: unknown) => Buffer.byteLength(JSON.stringify(data));
  t.diagnostic(
    `jobs ${bytes(legacy)} bytes, jobUpdates ${bytes(updates)} bytes`,
  );
  assert.ok(bytes(updates) < bytes(legacy) / 100);
});

test("removing a workspace protects live commands and releases only its own retained logs", async (t) => {
  const app = await launch();
  t.after(app.close);
  const { api } = app;
  const other = await api("space", {
    name: "other",
    path: "other",
    create: true,
  });
  const { id } = await api("job", {
    space: other.id,
    command: win ? "Start-Sleep -Seconds 20" : "sleep 20",
  });
  const keep = await api("job", { space, command: "echo keep" });
  await assert.rejects(api("unspace", { id: other.id }), /未绑定会话/);
  await api("kill", { space: other.id, id });
  for (let n = 0; n < 160; n++) {
    const [job] = await api("jobUpdates", { space: other.id });
    if (job.info.code !== null) break;
    await delay(50);
  }
  await api("unspace", { id: other.id });
  assert.deepEqual(await api("jobUpdates", { space: other.id }), []);
  assert.deepEqual(await api("jobs", { space: other.id }), []);
  assert.equal((await api("jobUpdates", { space }))[0].info.id, keep.id);
});
