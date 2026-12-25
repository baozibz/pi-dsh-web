import test from "node:test";
import assert from "node:assert/strict";
import { Jobs } from "../server/jobs.ts";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { launch } from "./harness.ts";

const win = process.platform === "win32";
const sleep = win ? "Start-Sleep -Milliseconds 1000" : "sleep 1";
const sid = "session-a",
  space = "default";
const run = async (jobs: Jobs, command: string, background = true) => {
  const r = await jobs.execute(
    tmpdir(),
    space,
    sid,
    command,
    { background, timeoutMs: 50, allowPromotion: true },
    new AbortController().signal,
  );
  assert.ok(r.job_id);
  return r;
};
test("job waits time out without killing, observers never consume, model reads advance exactly once", async (t) => {
  const jobs = new Jobs();
  t.after(() => jobs.shutdown());
  const { job_id } = await run(jobs, "echo FIRST; " + sleep + "; echo SECOND");
  const before = await jobs.read(job_id, space, sid, true, 1);
  assert.equal(before.released, "timeout");
  assert.equal(before.job.status, "running");
  await assert.rejects(jobs.read(job_id, space, "other"));
  await assert.rejects(jobs.read(job_id, "other", sid));
  assert.equal(jobs.list(space, "other").length, 0);
  const final = await jobs.read(job_id, space, sid, true, 8000);
  assert.equal(final.job.status, "completed");
  assert.match(before.text + final.text, /FIRST[\s\S]*SECOND/);
  assert.match(jobs.list(space, sid)[0].output, /FIRST[\s\S]*SECOND/);
  assert.equal((await jobs.read(job_id, space, sid)).text, "");
  assert.equal(jobs.takeNotices(sid).length, 0);
  assert.equal(jobs.stop(job_id, space, sid).outcome, "already-finished");
});
test("promote a slow foreground command, release wait on steering, kill safely and report reason", async (t) => {
  const jobs = new Jobs();
  t.after(() => jobs.shutdown());
  const result = await run(jobs, sleep + "; " + sleep, false);
  assert.ok(result.promoted);
  const id = result.job_id;
  const waiting = jobs.read(id, space, sid, true);
  jobs.interruptWait(sid);
  assert.equal((await waiting).released, "steered");
  const abort = new AbortController();
  const cancel = jobs.read(id, space, sid, true, 5000, abort.signal);
  abort.abort();
  await assert.rejects(cancel);
  assert.throws(() => jobs.stop(id, space, "other"));
  assert.equal(jobs.stop(id, space, sid, "test").job.status, "stopping");
  const ended = await jobs.read(id, space, sid, true, 8000);
  assert.equal(ended.job.status, "killed");
  assert.equal(ended.job.reason, "test");
  assert.equal(jobs.takeNotices(sid).length, 0);
});
test("discarded output carries a gap, failures carry exit status and emit one notice", async (t) => {
  const jobs = new Jobs();
  t.after(() => jobs.shutdown());
  jobs.outputLimit = 15;
  const { job_id } = await run(
    jobs,
    "echo 0123456789abcdefghijklmnopqrstuvwxyz; exit 7",
  );
  for (let i = 0; i < 160 && !jobs.list(space, sid)[0]?.ended; i++)
    await delay(50);
  assert.equal(jobs.takeNotices(sid).length, 1);
  assert.equal(jobs.takeNotices(sid).length, 0);
  const { job, text, gap } = await jobs.read(job_id, space, sid);
  assert.equal(job.status, "failed");
  assert.equal(job.code, 7);
  assert.equal(gap, true);
  assert.equal(text.length, 15);
  assert.ok(text.includes("xyz"));
});
test("escaped job output can be collected in full within the Pi response budget", async (t) => {
  const jobs = new Jobs();
  t.after(() => jobs.shutdown());
  const { job_id } = await run(
    jobs,
    win ? "Write-Output ('\"' * 21000)" : "printf '%021000d' 0 | tr 0 '\"'",
  );
  let chunk = await jobs.read(job_id, space, sid, true, 8000);
  assert.equal(chunk.job.status, "completed");
  assert.ok(chunk.more);
  let text = "";
  for (;;) {
    assert.ok(JSON.stringify(chunk).length <= 30000);
    text += chunk.text;
    if (!chunk.more) break;
    chunk = await jobs.read(job_id, space, sid);
  }
  assert.equal(text.trim(), '"'.repeat(21000));
});
test("workbench job scope survives navigation and manual commands stay out of model reads", async (t) => {
  const app = await launch();
  t.after(app.close);
  const { api } = app;
  const a = await api("new", { space }),
    b = await api("new", { space });
  const { id } = await api("job", { space, sid: a.id, command: sleep });
  assert.equal((await api("jobs", { space, sid: b.id })).length, 0);
  assert.equal((await api("jobs", { space })).length, 0);
  await assert.rejects(api("kill", { space, sid: b.id, id }));
  assert.equal((await api("jobs", { space, sid: a.id }))[0].id, id);
  await api("kill", { space, sid: a.id, id });
  for (let i = 0; i < 140; i++) {
    if ((await api("jobs", { space, sid: a.id }))[0]?.status === "killed")
      break;
    await delay(50);
  }
  assert.equal((await api("jobs", { space, sid: a.id }))[0].status, "killed");
  assert.equal((await api("history", { id: a.id })).messages.length, 0);
});
