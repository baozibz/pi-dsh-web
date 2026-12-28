import {
  spawn,
  execFile,
  execFileSync,
  type ChildProcess,
} from "node:child_process";
import type { JobInfo, JobUpdate } from "../shared/types.ts";
import { env, init, shell } from "./process.ts";
import { check, uuid, required } from "./store.ts";

type Job = {
  info: JobInfo;
  child?: ChildProcess;
  output: string;
  cursor: number;
  notice: boolean;
  attached: boolean;
  model: boolean;
  listeners: Set<() => void>;
};
const win = process.platform === "win32";
const active = (j: Job) => j.info.code === null;
const splitsPair = (text: string, index: number) =>
  index > 0 && text.codePointAt(index - 1) > 0xffff;
interface Launch {
  sid?: string;
  model?: boolean;
  attached?: boolean;
  label?: string;
}
export class Jobs {
  timeout = 600;
  outputLimit = 64000;
  historyLimit = 100;
  notify: (space: string, sid: string) => void = () => {};
  settled: (sid: string) => void = () => {};
  private items = new Map<string, Job>();
  private pending = new Set<string>();
  private steer = new Map<string, Set<() => void>>();
  private changed(j: Job) {
    const { space, sid } = j.info;
    const key = space + "/" + sid;
    if (this.pending.has(key)) return;
    this.pending.add(key);
    setTimeout(() => {
      this.pending.delete(key);
      this.notify(space, sid);
    }, 120).unref();
  }
  private owned(id: string, space: string, sid = "") {
    const j = this.items.get(id);
    check(
      j && j.info.space === space && j.info.sid === sid,
      "找不到当前会话的任务",
    );
    return j;
  }
  private visible(space: string, sid: string) {
    return [...this.items.values()]
      .filter(
        (j) => !j.attached && j.info.space === space && j.info.sid === sid,
      )
      .reverse();
  }
  list(space: string, sid = "") {
    return this.visible(space, sid).map((j) => ({
      ...j.info,
      output: j.output,
    }));
  }
  updates(
    space: string,
    sid = "",
    cursors?: Record<string, number>,
  ): JobUpdate[] {
    return this.visible(space, sid).map(
      ({ info: { command, ...info }, output }) => {
        const cursor = cursors?.[info.id];
        const from =
          Number.isSafeInteger(cursor) &&
          cursor >= info.dropped &&
          cursor <= info.dropped + output.length &&
          !splitsPair(output, cursor - info.dropped)
            ? cursor
            : info.dropped;
        return { info, from, text: output.slice(from - info.dropped) };
      },
    );
  }
  roster(space: string, sid: string, modelOnly = false) {
    return this.visible(space, sid)
      .filter((j) => !modelOnly || j.model)
      .map((j) => ({ ...j.info }));
  }
  counts() {
    const counts: Record<string, { running: number; total: number }> = {};
    for (const j of this.items.values()) {
      if (j.attached || !j.info.sid) continue;
      const c = (counts[j.info.sid] ??= { running: 0, total: 0 });
      c.total++;
      if (active(j)) c.running++;
    }
    return counts;
  }
  pendingNotice(sid: string) {
    return [...this.items.values()].some(
      (job) => job.info.sid === sid && job.notice,
    );
  }
  takeNotices(sid: string) {
    const notices: JobInfo[] = [];
    for (const job of this.items.values())
      if (job.info.sid === sid && job.notice) {
        job.notice = false;
        notices.push({ ...job.info });
      }
    return notices;
  }
  clearSession(sid: string) {
    for (const [id, j] of this.items)
      if (j.info.sid === sid) {
        if (active(j)) this.stop(id, j.info.space, sid, "会话已移除");
        this.items.delete(id);
        if (!j.attached) this.changed(j);
      }
  }
  forgetUnbound(space: string) {
    const jobs = this.visible(space, "");
    check(!jobs.some(active), "请先停止该工作区未绑定会话的后台任务");
    for (const job of jobs) this.items.delete(job.info.id);
  }
  interruptWait(sid: string) {
    for (const release of this.steer.get(sid) || []) release();
  }
  private async wait(
    j: Job,
    ms: number,
    signal?: AbortSignal,
    steerable = false,
  ) {
    signal?.throwIfAborted();
    if (!active(j)) return "settled";
    return new Promise<"settled" | "timeout" | "steered">((resolve, reject) => {
      const sid = j.info.sid;
      const finish = (result: "settled" | "timeout" | "steered") => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        j.listeners.delete(done);
        const releases = this.steer.get(sid);
        releases?.delete(release);
        if (!releases?.size) this.steer.delete(sid);
        if (signal?.aborted) reject(signal.reason);
        else resolve(result);
      };
      const done = () => finish("settled"),
        release = () => finish("steered"),
        abort = () => finish("timeout");
      const timer = setTimeout(() => finish("timeout"), ms);
      j.listeners.add(done);
      signal?.addEventListener("abort", abort, { once: true });
      if (steerable) {
        const releases = this.steer.get(sid) ?? new Set();
        this.steer.set(sid, releases);
        releases.add(release);
      }
    });
  }
  async read(
    id: string,
    space: string,
    sid: string,
    wait = false,
    timeout = 30000,
    signal?: AbortSignal,
  ) {
    const j = this.owned(id, space, sid);
    check(j.model && !j.attached, "没有这个后台任务");
    check(Number.isFinite(timeout) && timeout > 0, "等待时间必须大于零");
    const released = wait
      ? await this.wait(j, Math.min(timeout, 600000), signal, true)
      : undefined;
    signal?.throwIfAborted();
    const { dropped } = j.info;
    const gap = j.cursor < dropped;
    const start = Math.max(0, j.cursor - dropped);
    // A Pi tool result has a 30k character envelope. Escape-heavy output must
    // leave room for status, and the cursor must advance only by what we send.
    let text = j.output.slice(start, start + 18000);
    while (JSON.stringify(text).length > 24500)
      text = text.slice(0, Math.floor(text.length / 2));
    if (splitsPair(j.output, start + text.length)) text = text.slice(0, -1);
    j.cursor = dropped + start + text.length;
    if (!active(j)) j.notice = false;
    const { command, ...job } = j.info;
    return {
      job,
      text,
      gap,
      more: j.cursor < dropped + j.output.length,
      released,
    };
  }
  stop(
    id: string,
    space: string,
    sid = "",
    reason = "已请求停止",
    model = false,
  ) {
    const j = this.owned(id, space, sid);
    if (model) check(j.model && !j.attached, "没有这个后台任务");
    if (!active(j)) return { outcome: "already-finished", job: { ...j.info } };
    if (j.info.status !== "stopping") {
      j.info.status = "stopping";
      j.info.reason = reason.slice(0, 256);
      j.notice = false;
      this.changed(j);
      const child = j.child;
      if (child?.pid && child.exitCode === null) {
        if (win)
          execFile(
            "taskkill",
            ["/pid", String(child.pid), "/t", "/f"],
            { windowsHide: true, timeout: 2500 },
            (err) => {
              if (err && active(j)) child.kill();
            },
          );
        else
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill();
          }
      }
    }
    return { outcome: "cancellation-requested", job: { ...j.info } };
  }
  shutdown() {
    for (const j of this.items.values()) {
      const pid = j.child?.pid;
      if (!pid || !active(j) || j.child.exitCode !== null) continue;
      try {
        if (win)
          execFileSync("taskkill", ["/pid", String(pid), "/t", "/f"], {
            windowsHide: true,
            stdio: "ignore",
            timeout: 2500,
          });
        else process.kill(-pid, "SIGKILL");
      } catch {
        j.child.kill();
      }
    }
  }
  start(cwd: string, space: string, command: string, options: Launch = {}) {
    required(command, 20000);
    check([...this.items.values()].filter(active).length < 12, "后台任务已满");
    const sid = options.sid || "",
      id = uuid();
    const child = spawn(shell, [...init, win ? "-Command" : "-c", command], {
      cwd,
      env: env(),
      windowsHide: true,
      detached: !win,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const info: JobInfo = {
      id,
      sid,
      space,
      command,
      kind: win ? "pwsh" : "bash",
      label: options.label?.slice(0, 200) || command.slice(0, 200),
      started: Date.now(),
      code: null,
      status: "running",
      dropped: 0,
    };
    const j: Job = {
      info,
      child,
      output: "",
      cursor: 0,
      notice: false,
      attached: !!options.attached,
      model: !!options.model,
      listeners: new Set(),
    };
    this.items.set(id, j);
    if (!j.attached) this.changed(j);
    const chunk = (data: string) => {
      const joined = j.output + data;
      let start = Math.max(0, joined.length - this.outputLimit);
      if (splitsPair(joined, start)) start++;
      info.dropped += start;
      j.output = joined.slice(start);
      if (!j.attached) this.changed(j);
    };
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding("utf8").on("data", chunk);
    const timer = options.model
      ? undefined
      : setTimeout(() => {
          if (this.items.has(id)) this.stop(id, space, sid, "手动命令超时");
        }, this.timeout * 1000);
    child.on("error", (e) => chunk(e.message));
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const killed = info.status === "stopping";
      info.code = code ?? -1;
      info.status = killed ? "killed" : code === 0 ? "completed" : "failed";
      info.ended = Date.now();
      if (signal) info.signal = signal;
      j.child = undefined;
      if (!j.attached) {
        this.changed(j);
        if (j.model && !killed && this.items.has(id)) {
          j.notice = true;
          setImmediate(() => {
            if (j.notice) this.settled(sid);
          });
        }
      }
      for (const done of j.listeners) done();
      if (j.attached || !this.items.has(id)) return;
      if (this.items.size > this.historyLimit) {
        for (const [key, old] of this.items) {
          if (!active(old) && !old.attached && !old.notice && old !== j) {
            this.items.delete(key);
            this.changed(old);
          }
          if (this.items.size <= this.historyLimit) break;
        }
      }
    });
    return j;
  }
  async execute(
    cwd: string,
    space: string,
    sid: string,
    command: string,
    options: {
      background: boolean;
      timeoutMs?: number;
      description?: string;
      allowPromotion: boolean;
    },
    signal: AbortSignal,
  ) {
    signal?.throwIfAborted();
    const ms = options.timeoutMs ?? this.timeout * 1000;
    check(
      Number.isSafeInteger(ms) && ms > 0 && ms <= 3600000,
      "命令等待时间应为 1–3600000 毫秒",
    );
    check(
      !options.background || options.allowPromotion,
      "当前预设未开启后台任务",
    );
    const job = this.start(cwd, space, command, {
      sid,
      model: true,
      attached: !options.background,
      label: options.description,
    });
    const id = job.info.id;
    if (options.background)
      return { job_id: id, job: id, status: job.info.status };
    try {
      const result = await this.wait(job, ms, signal);
      if (result === "timeout" && active(job)) {
        if (options.allowPromotion) {
          job.attached = false;
          this.changed(job);
          return {
            job_id: id,
            job: id,
            status: job.info.status,
            promoted: true,
            timeoutMs: ms,
          };
        }
        this.stop(id, space, sid, "前台命令超时");
        throw Error("命令超时");
      }
      return {
        code: job.info.code,
        output: job.output,
        dropped: job.info.dropped,
      };
    } catch (error) {
      if (active(job) && this.items.has(id))
        this.stop(id, space, sid, "前台执行已取消");
      throw error;
    } finally {
      if (job.attached) this.items.delete(id);
    }
  }
}
