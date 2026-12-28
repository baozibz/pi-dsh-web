import type { Task } from "../shared/types.ts";
import type { TaskHost } from "./ports.ts";
import { nextTime, repeat } from "./schedule.ts";
import { check, required, uuid } from "./store.ts";
import { validProfile } from "../shared/catalog.ts";
import { backend } from "./backends.ts";

export class Automation {
  private readonly host: TaskHost;
  constructor(host: TaskHost) {
    this.host = host;
    const store = host.db;
    for (const task of store.all("tasks"))
      if (task.running)
        store.put("tasks", {
          ...task,
          running: false,
          error: "上次执行被中断",
        });
  }
  remove(id: string) {
    check(!this.host.db.get("tasks", id).running, "执行中");
    this.host.db.del("tasks", id);
    this.host.emit("tasks", {});
  }
  action(id: string, action: unknown) {
    if (action === "remove") return this.remove(id);
    const t = this.host.db.get("tasks", id);
    check(!t.running, "执行中");
    if (action === "run") {
      check(
        !t.targetSession || !this.host.isRunning(t.targetSession),
        "目标会话正在执行",
      );
      this.dispatch(id, true);
      return;
    }
    check(action === "toggle", "未知任务操作");
    t.state = t.state === "on" ? "paused" : "on";
    if (t.state === "on") t.next = nextTime(t);
    this.host.db.put("tasks", t);
    this.host.emit("tasks", {});
  }
  private dispatch(id: string, manual: boolean) {
    void this.runTask(id, manual).catch((e) =>
      this.host.emit("warning", { message: e.message }),
    );
  }
  save(input: Partial<Task>) {
    const old: Partial<Task> = input.id
      ? this.host.db.get("tasks", input.id)
      : {};
    check(!old.running, "任务执行中");
    const t: Task = {
      ...old,
      id: old.id || uuid(),
      next: 0,
      name: required(input.name, 120),
      prompt: required(input.prompt),
      space: input.space,
      model: input.model,
      backend:
        input.target === "this_session"
          ? undefined
          : backend(input.backend ?? old.backend),
      interval: Number(input.interval) || 0,
      at: Number(input.at) || 0,
      cron: input.cron?.trim(),
      rrule: input.rrule?.trim(),
      target: input.target || old.target || "new",
      profile: validProfile(input.profile) ? input.profile : old.profile,
      zone: input.zone || "Asia/Shanghai",
      state: input.state === "paused" ? "paused" : "on",
    };
    check(
      ["this_session", "new_once", "new"].includes(t.target),
      "无效的投递目标",
    );
    check(
      [t.rrule, t.cron, t.interval, t.at].filter(Boolean).length === 1,
      "请选择一种运行方式",
    );
    if (t.target === "this_session") {
      const target = this.host.session(
        required(input.targetSession || old.targetSession, 100),
      );
      check(
        target.space === t.space && !target.parent,
        "目标会话不在该工作区或属于子会话",
      );
      t.targetSession = target.id;
      t.model = target.model;
      t.backend = backend(target.backend);
    } else if (
      t.target === "new_once" &&
      old.target === "new_once" &&
      old.space === t.space &&
      old.model === t.model &&
      (old.backend ?? "pi") === t.backend
    )
      t.targetSession = old.targetSession;
    else t.targetSession = undefined;
    this.host.db.folder(t.space);
    this.host.db.get("models", t.model);
    t.next = nextTime(t);
    this.host.db.put("tasks", t);
    this.host.emit("tasks", {});
    return t;
  }
  private async runTask(id: string, manual = false) {
    const task = this.host.db.get("tasks", id);
    check(!task.running, "任务执行中");
    const target = task.targetSession;
    if (target && this.host.isRunning(target)) {
      check(!manual, "目标会话正在执行");
      return;
    }
    const due = task.next <= Date.now();
    if (!manual && (!due || task.state !== "on")) return;
    if (due && task.state === "on") {
      if (task.rrule) task.next = repeat(task.rrule) ?? 0;
      else if (task.cron || task.interval) task.next = nextTime(task);
      else task.next = 0;
      if (!task.next) task.state = "ended";
    }
    task.running = true;
    task.last = Date.now();
    task.error = "";
    this.host.db.put("tasks", task);
    this.host.emit("tasks", {});
    try {
      const session = target
        ? this.host.session(target)
        : this.host.create({
            ...task,
            taskId: id,
            title: task.name,
            permission: "ask",
          });
      check(session.space === task.space, "目标工作区已变化");
      if (task.target === "new_once") task.targetSession = session.id;
      task.session = session.id;
      this.host.db.put("tasks", task);
      await this.host.run(session.id, { text: task.prompt }, "schedule");
      const end = this.host.session(session.id);
      task.error = end.error || (end.status === "aborted" ? "已停止" : "");
      task.receipts = [
        {
          at: task.last,
          session: session.id,
          status: end.status,
          error: task.error,
        },
        ...(task.receipts || []),
      ].slice(0, 50);
    } catch (e) {
      task.error = e.message;
    } finally {
      task.running = false;
      this.host.db.put("tasks", task);
      this.host.emit("tasks", {});
    }
  }
  tick() {
    for (const t of this.host.db.all("tasks"))
      if (t.state === "on" && !t.running && t.next <= Date.now())
        this.dispatch(t.id, false);
  }
}
