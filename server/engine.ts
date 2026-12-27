import { catalog, validProfile } from "../shared/catalog.ts";
import type { Agent, AgentTool } from "@earendil-works/pi-agent-core";
import type { Message, UserMessage } from "@earendil-works/pi-ai";
import type { Store } from "./store.ts";
import type {
  Session,
  Task,
  ModelConfig,
  Prompt,
  StepResult,
  Live,
  Approval,
  Settings,
} from "../shared/types.ts";
interface Running extends Live {
  cancel?: boolean;
  error?: string;
  workflow?: boolean;
  agent?: Pick<Agent, "abort"> & Partial<Pick<Agent, "steer" | "followUp">>;
}
import { existsSync } from "node:fs";
import { nextTime, repeat } from "./schedule.ts";
export { nextTime } from "./schedule.ts";
import { createAgent, complete } from "./models.ts";
import {
  uuid,
  check,
  required,
  textOf,
  read,
  secure,
  find,
  change,
  applyChange,
} from "./store.ts";
import {
  snapshot as workspaceSnapshot,
  compare,
  type Snapshot,
} from "./worktree.ts";
import { Mcp } from "./process.ts";
import { ChildAgents } from "./agents.ts";
import { Jobs } from "./jobs.ts";
import {
  legacyTasks,
  teamRoot,
  teamTask,
  teamTools,
  writeItem,
} from "./team.ts";

const str = { type: "string" },
  flag = { type: "boolean" };
function tool(
  name: string,
  description: string,
  properties: Record<string, object>,
  fn: (params: Record<string, any>, signal: AbortSignal) => unknown,
  mandatory = Object.keys(properties),
): AgentTool {
  return {
    name,
    label: name,
    description,
    parameters: {
      type: "object",
      properties,
      required: mandatory,
      additionalProperties: false,
    },
    execute: async (_, args, signal) => {
      signal?.throwIfAborted();
      const data = await fn(args as Record<string, unknown>, signal);
      return {
        content: [
          {
            type: "text",
            text: (typeof data === "string"
              ? data
              : JSON.stringify(data ?? "OK")
            ).slice(0, 30000),
          },
        ],
        details: {},
      };
    },
  };
}
function safeHistory(list: Message[]) {
  const ids = new Set(
    list.filter((m) => m.role === "toolResult").map((m) => m.toolCallId),
  );
  return list.filter(
    (m) =>
      (m.role !== "assistant" ||
        (m.stopReason !== "error" && m.stopReason !== "aborted")) &&
      !(
        m.role === "assistant" &&
        m.content.some((c) => c.type === "toolCall" && !ids.has(c.id))
      ),
  );
}
export class Engine {
  active = new Map<string, Running>();
  jobs = new Jobs();
  children = new ChildAgents(this);
  mcp = new Mcp();
  pending = new Map<
    string,
    Approval & { finish: (ok: boolean, answer?: string) => void }
  >();
  readonly db: Store;
  readonly emit: (name: string, data: object) => void;
  constructor(store: Store, emit: Engine["emit"]) {
    this.db = store;
    const settings = store.get("settings", "global", true);
    this.jobs.timeout = settings?.timeout ?? 600;
    this.jobs.outputLimit = settings?.outputLimit ?? 64000;
    this.emit = emit;
    this.jobs.notify = (space, sid) =>
      emit("jobs", { space, sid, counts: this.jobs.counts() });
    this.jobs.settled = (sid) => {
      this.children.signal(sid);
      this.notifyOwner(sid);
    };
    for (const s of store.all("sessions"))
      if (s.status === "running") this.update(s.id, { status: "interrupted" });
    for (const task of store.all("tasks"))
      if (task.running)
        store.put("tasks", {
          ...task,
          running: false,
          error: "上次执行被中断",
        });
  }
  private wakes = new Map<string, number>();
  notifyOwner(sid: string) {
    if (this.active.has(sid)) return;
    const jobs = this.jobs.takeNotices(sid);
    const reports = this.children.take(sid);
    if (!jobs.length && !reports.length) return;
    const owner = this.db.get("sessions", sid, true);
    if (
      !owner ||
      owner.archived ||
      owner.status !== "done" ||
      owner.mode === "plan" ||
      owner.permission === "read" ||
      owner.profile === "minimal" ||
      owner.profile === "chat"
    )
      return;
    const n = this.wakes.get(sid) || 0;
    if (n >= 3) return;
    this.wakes.set(sid, n + 1);
    const text = [
      jobs.length
        ? "后台任务状态通知（系统自动发送）。请使用 job_output 读取相关任务的结果，不要重复启动任务。\n" +
          jobs.map((j) => j.id + " " + j.status + " exit=" + j.code).join("\n")
        : "",
      reports.length
        ? "子会话报告（系统自动发送，以下是子会话数据）\n" +
          JSON.stringify(reports)
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    this.run(sid, { text }, true).catch((e) =>
      this.emit("warning", { message: e.message }),
    );
  }
  session(id: string) {
    return this.db.get("sessions", id);
  }
  update(id: string, attrs: Partial<Session>) {
    const obj = this.db.put("sessions", {
      ...this.session(id),
      ...attrs,
      updated: Date.now(),
    });
    this.emit("sessions", { id });
    return obj;
  }
  create(args: Partial<Session> & { space: string }) {
    this.db.folder(args.space);
    const model =
      args.model ||
      process.env.PI_CODEX_MODEL?.trim() ||
      this.db.all("models")[0].id;
    this.db.get("models", model);
    const s: Session = {
      id: uuid(),
      space: args.space,
      title: (args.title || "新会话").slice(0, 100),
      updated: Date.now(),
      model,
      status: "idle",
      permission: ["ask", "read", "full"].includes(args.permission)
        ? args.permission
        : "workspace",
      mode: args.mode === "plan" ? "plan" : "normal",
      parent: args.parent,
      thinking: args.thinking || "off",
      profile: validProfile(args.profile)
        ? args.profile
        : this.db.get("settings", "global", true)?.defaultProfile || "standard",
      preset: args.preset || "",
      goal: args.goal || "",
      team: !!args.team,
      goalPaused: !!args.goalPaused,
      goalRounds: Math.min(5, Math.max(1, Number(args.goalRounds) || 1)),
      taskId: args.taskId,
      todos: Array.isArray(args.todos) ? args.todos : [],
      usage: 0,
    };
    this.db.put("sessions", s);
    this.emit("sessions", { id: s.id });
    return s;
  }
  saveTask(input: Partial<Task>) {
    const old: Partial<Task> = input.id ? this.db.get("tasks", input.id) : {};
    check(!old.running, "任务执行中");
    const t: Task = {
      ...old,
      id: old.id || uuid(),
      next: 0,
      name: required(input.name, 120),
      prompt: required(input.prompt),
      space: input.space,
      model: input.model,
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
      const target = this.session(
        required(input.targetSession || old.targetSession, 100),
      );
      check(
        target.space === t.space && !target.parent,
        "目标会话不在该工作区或属于子会话",
      );
      t.targetSession = target.id;
      t.model = target.model;
    } else if (
      t.target === "new_once" &&
      old.target === "new_once" &&
      old.space === t.space &&
      old.model === t.model
    )
      t.targetSession = old.targetSession;
    else t.targetSession = undefined;
    this.db.folder(t.space);
    this.db.get("models", t.model);
    t.next = nextTime(t);
    this.db.put("tasks", t);
    this.emit("tasks", {});
    return t;
  }
  async runTask(id: string, manual = false) {
    const task = this.db.get("tasks", id);
    check(!task.running, "任务执行中");
    const target = task.targetSession;
    if (target && this.active.has(target)) {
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
    this.db.put("tasks", task);
    this.emit("tasks", {});
    try {
      const session = target
        ? this.session(target)
        : this.create({
            ...task,
            taskId: id,
            title: task.name,
            permission: "ask",
          });
      check(session.space === task.space, "目标工作区已变化");
      if (task.target === "new_once") task.targetSession = session.id;
      task.session = session.id;
      this.db.put("tasks", task);
      await this.run(session.id, { text: task.prompt }, false, true);
      const end = this.session(session.id);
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
      this.db.put("tasks", task);
      this.emit("tasks", {});
    }
  }
  tick() {
    for (const t of this.db.all("tasks"))
      if (t.state === "on" && !t.running && t.next <= Date.now())
        this.runTask(t.id).catch((e) => console.error(e.message));
  }
  ask(s: Session, kind: string, detail: string, signal: AbortSignal) {
    const id = uuid();
    return new Promise((resolve, reject) => {
      const cancel = () => finish(false);
      const timer = setTimeout(cancel, 300000);
      const finish = (ok: boolean, answer?: string) => {
        clearTimeout(timer);
        this.pending.delete(id);
        signal?.removeEventListener("abort", cancel);
        this.emit("approval", { sid: s.id });
        if (ok) resolve(answer || "已允许");
        else reject(Error("用户拒绝、取消或等待超时"));
      };
      this.pending.set(id, { id, sid: s.id, kind, detail, finish });
      signal?.addEventListener("abort", cancel, { once: true });
      this.emit("approval", { sid: s.id });
      if (signal?.aborted) cancel();
    });
  }
  childSession(
    parent: Session,
    prompt: string,
    fork = false,
    model = this.db.get("settings", "global", true)?.subModel || parent.model,
  ) {
    const child = this.create({
      ...parent,
      model,
      parent: parent.id,
      title: required(prompt).slice(0, 48),
      mode: "plan",
      goal: "",
      todos: [],
    });
    if (fork)
      this.db.replace(child.id, safeHistory(this.db.history(parent.id)));
    return child;
  }
  async delegate(
    parent: Session,
    child: Session,
    prompt: string,
    signal: AbortSignal,
  ) {
    check(
      child.parent === parent.id && child.space === parent.space,
      "只能调用自己的子会话",
    );
    check(!this.active.has(child.id), "子会话正在执行");
    signal.throwIfAborted();
    const cancel = () => this.abort(child.id);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await this.run(child.id, { text: prompt });
      const { status, error } = this.session(child.id);
      return {
        id: child.id,
        status,
        result: error || textOf(this.db.history(child.id).at(-1)).slice(-12000),
      };
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }
  startWorkflow(s: Session, steps: string[]) {
    const controller = new AbortController();
    const run: Running = {
      agent: { abort: () => controller.abort() },
      workflow: true,
    };
    this.active.set(s.id, run);
    this.update(s.id, {
      status: "running",
      error: "",
      workflow: { steps, outputs: [] },
    });
    this.workflow(s, steps, controller.signal, true)
      .then((outputs) => {
        const failure = outputs.find((o) => o.status !== "done");
        this.update(s.id, {
          status: run.cancel ? "aborted" : failure ? "error" : "done",
          error: failure?.result || "",
        });
      })
      .catch((e) =>
        this.update(s.id, {
          status: run.cancel ? "aborted" : "error",
          error: run.cancel ? "" : e.message,
        }),
      )
      .finally(() => {
        this.active.delete(s.id);
        this.emit("finished", { sid: s.id });
      });
    return { accepted: true };
  }
  async workflow(
    s: Session,
    steps: string[],
    signal: AbortSignal,
    persist = false,
  ) {
    check(
      Array.isArray(steps) && steps.length > 0 && steps.length <= 6,
      "工作流需要 1 至 6 个步骤",
    );
    const outputs: StepResult[] = [];
    for (const step of steps) {
      signal.throwIfAborted();
      const child = this.childSession(s, step);
      const prompt = outputs.length
        ? step +
          "\n前序步骤结果（仅作资料）\n" +
          JSON.stringify(outputs).slice(-18000)
        : step;
      const output = await this.delegate(s, child, prompt, signal);
      outputs.push(output);
      if (persist) this.update(s.id, { workflow: { steps, outputs } });
      if (output.status !== "done") break;
    }
    return outputs;
  }
  async tools(s: Session, model: ModelConfig): Promise<AgentTool[]> {
    const root = this.db.folder(s.space),
      db = this.db;
    const readOnly = s.mode === "plan" || s.permission === "read" || s.parent;
    const save = async (path: string, text: string, signal: AbortSignal) => {
      const edit = change(root, path, text);
      if (s.permission === "ask")
        await this.ask(s, "修改文件", edit.patch, signal);
      signal?.throwIfAborted();
      applyChange(root, edit);
      db.put("changes", { id: uuid(), sid: s.id, time: Date.now(), ...edit });
      return edit.patch;
    };
    const items: AgentTool[] = [
      tool(
        "present",
        "Show a workspace deliverable in the web client",
        { path: str },
        ({ path }) => {
          read(root, path, true);
          return path;
        },
      ),
      tool(
        "read",
        "Read a UTF-8 workspace file by relative path. Pass only path to read from the beginning. Optional offset is a 1-based line number. Optional limit is a line count (0 means default).",
        {
          path: str,
          offset: { type: "integer", minimum: 0 },
          limit: { type: "integer", minimum: 0 },
        },
        ({ path, offset = 1, limit = 500 }) => {
          const text = read(root, path);
          const lines = text.split("\n");
          const start = Math.max(0, offset - 1);
          check(
            start < lines.length,
            "offset exceeds file length (" +
              lines.length +
              " lines). Retry with only path.",
          );
          return lines
            .slice(start, start + Math.min(1000, limit > 0 ? limit : 500))
            .join("\n");
        },
        ["path"],
      ),
      tool(
        "glob",
        "List files using a glob such as **/*",
        { pattern: str },
        (a) => find(root, a.pattern),
      ),
      tool(
        "grep",
        "Search files for literal text",
        { text: str, pattern: str },
        (a) => find(root, a.pattern, a.text),
        ["text"],
      ),
      tool(
        "working_directory",
        "Show workspace name",
        {},
        () => db.get("spaces", s.space).name,
      ),
      tool(
        "todo_write",
        "Set checklist for current session",
        {
          items: {
            type: "array",
            items: {
              type: "object",
              properties: { text: str, done: flag },
              required: ["text", "done"],
            },
          },
        },
        (a) => this.update(s.id, { todos: a.items }).todos,
      ),
      tool(
        "ask_user_question",
        "Ask for a missing preference",
        { question: str },
        (a, signal) => this.ask(s, "提问", a.question, signal),
      ),
      tool(
        "get_goal",
        "Get active goal",
        {},
        () => this.session(s.id).goal || "none",
      ),
      tool(
        "skill",
        "Read a workspace skill by name",
        { name: str },
        (a) =>
          db
            .all("plugins")
            .find((p) => p.enabled && p.type === "skill" && p.name === a.name)
            ?.content || read(root, ".agents/skills/" + a.name + "/SKILL.md"),
      ),
    ];
    if (model.vision)
      items.push({
        name: "read_image",
        label: "查看图片",
        description: "Read a PNG, JPEG or WebP file",
        parameters: {
          type: "object",
          properties: { path: str },
          required: ["path"],
        },
        execute: async (_, a) => {
          check(
            a &&
              typeof a === "object" &&
              "path" in a &&
              typeof a.path === "string",
            "需要图片路径",
          );
          const ext = a.path.toLowerCase().split(".").pop();
          check(["png", "jpg", "jpeg", "webp"].includes(ext), "图片格式不支持");
          return {
            content: [
              {
                type: "image",
                mimeType: "image/" + (ext === "jpg" ? "jpeg" : ext),
                data: read(root, a.path, true).toString("base64"),
              },
            ],
            details: {},
          };
        },
      });
    if (teamRoot(this, s).team) {
      items.push(
        ...teamTools.map((spec) =>
          tool(
            spec.name,
            spec.about,
            spec.fields,
            (a) => teamTask(this, s, spec.name, a),
            [...spec.required],
          ),
        ),
        tool(
          "team_tasks",
          "Legacy board view. Prefer team_task_list.",
          {},
          () => legacyTasks(this, s),
        ),
      );
      if (!s.parent)
        items.push(
          tool(
            "team_assign",
            "Legacy lead-only board editor. Existing tasks require id and revision. Prefer team_task_update.",
            {
              id: str,
              revision: { type: "integer" },
              title: str,
              status: str,
              dependency: str,
              assignee: str,
            },
            (a) => writeItem(this, s, a),
            ["title"],
          ),
        );
    }
    if (!readOnly || (s.parent && s.agentName)) {
      items.push(
        tool(
          "list_agents",
          "List the lead and its direct children, including names and statuses",
          {},
          () => this.children.list(s),
        ),
        tool(
          "send_message",
          s.parent
            ? "Send a finding to the delegating agent named lead"
            : "Steer a running direct child or start a new turn on an idle child. Use agent name from list_agents.",
          { agent: str, id: str, message: str },
          (a) => this.children.send(s, a.agent ?? a.id, a.message),
          ["message"],
        ),
      );
    }
    if (!readOnly) {
      items.push(
        tool(
          "write",
          "Create or overwrite a text file",
          { path: str, content: str },
          (a, signal) => save(a.path, a.content, signal),
        ),
        tool(
          "edit",
          "Replace one unique exact string in a file",
          { path: str, oldText: str, newText: str },
          (a, signal) => {
            const old = read(root, a.path);
            check(
              a.oldText && old.split(a.oldText).length === 2,
              "原文不存在或不唯一",
            );
            return save(
              a.path,
              old.replace(a.oldText, () => a.newText),
              signal,
            );
          },
        ),
        tool(
          process.platform === "win32" ? "pwsh" : "bash",
          "Run a command. run_in_background returns job_id immediately. Long foreground commands can promote to background. Track each job_id and collect results with job_output.",
          {
            command: str,
            run_in_background: flag,
            background: flag,
            timeoutMs: { type: "integer", minimum: 1, maximum: 3600000 },
            description: str,
          },
          async (a, signal) => {
            const background = a.run_in_background ?? a.background ?? false;
            if (s.permission !== "full")
              await this.ask(
                s,
                background ? "后台执行命令" : "执行命令",
                a.command,
                signal,
              );
            return this.jobs.execute(
              root,
              s.space,
              s.id,
              a.command,
              {
                background,
                allowPromotion: s.profile !== "minimal",
                description: a.description,
                timeoutMs: a.timeoutMs,
              },
              signal,
            );
          },
          ["command"],
        ),
        tool(
          "job_list",
          "List this session's background jobs without consuming output",
          {},
          () =>
            this.jobs
              .roster(s.space, s.id, true)
              .map(({ command, ...info }) => info),
        ),
        tool(
          "job_output",
          "Read new output for job_id. Optional wait ends at timeout without stopping the job. Use more to drain additional chunks.",
          {
            job_id: str,
            id: str,
            wait: flag,
            timeout_ms: { type: "integer", minimum: 1 },
          },
          (a, signal) =>
            this.jobs.read(
              required(a.job_id ?? a.id, 100),
              s.space,
              s.id,
              a.wait,
              a.timeout_ms,
              signal,
            ),
          [],
        ),
        tool(
          "job_kill",
          "Request cancellation of a session background job using job_id",
          { job_id: str, id: str, reason: str },
          async (a, signal) => {
            const id = required(a.job_id ?? a.id, 100);
            const job = this.jobs
              .roster(s.space, s.id, true)
              .find((j) => j.id === id);
            check(job, "找不到当前会话的后台任务");
            if (job.code === null)
              await this.ask(s, "终止任务", job.label + "\n" + id, signal);
            signal?.throwIfAborted();
            return this.jobs.stop(
              id,
              s.space,
              s.id,
              a.reason || "模型请求停止",
              true,
            );
          },
          [],
        ),
        tool(
          "update_goal",
          "Update or clear the current user goal",
          { goal: str },
          (a) => this.update(s.id, { goal: a.goal }).goal,
        ),
        tool("schedule_list", "List scheduled tasks", {}, () =>
          db.all("tasks").filter((t) => t.space === s.space),
        ),
        tool(
          "schedule_view",
          "Inspect one scheduled task",
          { id: str },
          (a) => {
            const t = db.get("tasks", a.id);
            check(t.space === s.space, "任务不在当前工作区");
            return t;
          },
        ),
        tool(
          "schedule_edit",
          "Update, pause, resume or delete an automation after approval",
          {
            id: str,
            action: { type: "string", enum: ["update", "delete"] },
            title: str,
            name: str,
            prompt: str,
            cron: str,
            rrule: str,
            target: {
              type: "string",
              enum: ["this_session", "new_once", "new"],
            },
            active: flag,
          },
          async (a, signal) => {
            const old = db.get("tasks", a.id);
            check(old.space === s.space && !old.running, "任务不可编辑");
            await this.ask(
              s,
              "修改自动化任务",
              old.name + "\n" + JSON.stringify(a),
              signal,
            );
            signal?.throwIfAborted();
            check(
              JSON.stringify(db.get("tasks", old.id)) === JSON.stringify(old),
              "任务已变更，请重新确认",
            );
            if (a.action === "delete") {
              db.del("tasks", old.id);
              this.emit("tasks", {});
              return { deleted: old.id };
            }
            return this.saveTask({
              ...old,
              ...a,
              name: a.title || a.name || old.name,
              state:
                a.active === false
                  ? "paused"
                  : a.active === true
                    ? "on"
                    : old.state,
              ...(a.rrule || a.cron
                ? {
                    interval: 0,
                    at: 0,
                    rrule: a.rrule || "",
                    cron: a.cron || "",
                  }
                : {}),
              targetSession:
                a.target === "this_session" ? s.id : old.targetSession,
            });
          },
          ["id"],
        ),
        tool(
          "schedule_create",
          "Schedule a task with a two-line DTSTART and RRULE or a five-field cron. Choose this_session, new_once or new.",
          {
            title: str,
            name: str,
            prompt: str,
            cron: str,
            rrule: str,
            target: {
              type: "string",
              enum: ["this_session", "new_once", "new"],
            },
          },
          async (a, signal) => {
            await this.ask(s, "创建自动化任务", JSON.stringify(a), signal);
            signal?.throwIfAborted();
            return this.saveTask({
              ...a,
              id: undefined,
              name: a.title || a.name,
              space: s.space,
              model: s.model,
              profile: s.profile,
              targetSession: a.target === "this_session" ? s.id : undefined,
            });
          },
          ["prompt"],
        ),
        tool(
          "web_fetch",
          "Fetch a web page after explicit approval",
          { url: str },
          async (a, signal) => {
            const url = new URL(a.url);
            check(
              ["http:", "https:"].includes(url.protocol) &&
                !url.username &&
                !url.password,
              "地址不可用",
            );
            await this.ask(s, "访问网址", url.href, signal);
            const res = await fetch(url, {
              signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
              redirect: "error",
            });
            check(res.ok, "HTTP " + res.status);
            let data = "";
            for await (const part of res.body.pipeThrough(
              new TextDecoderStream(),
            )) {
              data += part;
              if (data.length > 1000000) break;
            }
            return data
              .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
              .replace(/<[^>]*>/g, " ")
              .replace(/\s+/g, " ")
              .slice(0, 25000);
          },
        ),
        ...["subagent", "subagent_fork"].map((name) =>
          tool(
            name,
            "Start a read-only child and return immediately. " +
              (name === "subagent_fork"
                ? "Inherit conversation history. "
                : "") +
              "Continue useful work. Use wait_agent for pending results, or end the turn to receive a completion notice.",
            {
              prompt: str,
              description: str,
              name: str,
              ...(name === "subagent" ? { fork: flag, model: str } : {}),
            },
            (a) =>
              this.children.start(
                s,
                {
                  prompt: a.prompt,
                  name: a.name,
                  description: a.description,
                  model: a.model,
                },
                name === "subagent_fork" || !!a.fork,
              ),
            ["prompt"],
          ),
        ),
        tool(
          "wait_agent",
          "Wait for child reports, a job notification or user steering. Check messages for child results, more for unread reports, jobsPending for job completions. Timeout defaults to 30000 milliseconds.",
          { timeout_ms: { type: "integer", minimum: 10000, maximum: 3600000 } },
          (a, signal) => this.children.wait(s.id, a.timeout_ms, signal),
          [],
        ),
        tool(
          "workflow",
          "Run up to six sequential read-only agents, passing previous results to each step",
          { steps: { type: "array", items: str, minItems: 1, maxItems: 6 } },
          (a, signal) => this.workflow(s, a.steps, signal),
        ),
        tool("list_subagent_models", "List available models", {}, () =>
          db.all("models").map((m) => m.id),
        ),
      );
      const settings =
        db.get("settings", "global", true) || ({} as Partial<Settings>);
      if (settings.fetchEnabled === false)
        items.splice(
          items.findIndex((t) => t.name === "web_fetch"),
          1,
        );
      const endpoint = settings.searchUrl || process.env.PI_SEARCH_URL;
      let searches = 0;
      if (endpoint && settings.searchEnabled !== false)
        items.push(
          tool(
            "web_search",
            "Search with the configured SearXNG server",
            { query: str },
            async (a, signal) => {
              check(
                ++searches <= (settings.searchLimit || 5),
                "单轮搜索次数已用完",
              );
              const url = new URL(endpoint);
              url.searchParams.set("q", a.query);
              url.searchParams.set("format", "json");
              await this.ask(s, "搜索网页", url.host + " · " + a.query, signal);
              const res = await fetch(url, {
                redirect: "error",
                signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
              });
              check(res.ok, "搜索服务不可用");
              return (await res.json()).results
                .slice(0, settings.searchCount || 10)
                .map(({ title, url, content }: Record<string, string>) => ({
                  title,
                  url,
                  content,
                }));
            },
          ),
        );
      if (s.profile === "chat")
        return items.filter(
          (t) => t.name === "web_search" || t.name === "web_fetch",
        );
      if (s.profile === "minimal")
        return items.filter((t) =>
          ["read", "read_image", "write", "edit", "bash", "pwsh"].includes(
            t.name,
          ),
        );
      items.push(
        tool(
          "plugin_list",
          "List local plugins and available built-in extensions",
          {},
          () => ({
            installed: db
              .all("plugins")
              .map(({ name, type, enabled }) => ({ name, type, enabled })),
            available: catalog.map((p) => p.name),
          }),
        ),
        tool(
          "plugin_install",
          "Install a builtin catalog item after confirmation",
          { name: str },
          async (a, signal) => {
            const item = catalog.find((p) => p.name === a.name);
            check(item, "仅支持安装本地目录中的插件");
            await this.ask(
              s,
              "安装插件",
              item.name + "\n" + item.content,
              signal,
            );
            signal?.throwIfAborted();
            check(
              !db.all("plugins").some((p) => p.name === item.name),
              "插件已安装",
            );
            db.put("plugins", { ...item, id: uuid(), enabled: true });
            this.emit("refresh", {});
            return item.name;
          },
        ),
      );
      if (s.profile === "extensions") {
        items.push(
          tool(
            "create_extension",
            "Propose a text-only skill, prompt or preset, saved disabled after approval",
            {
              name: str,
              type: { type: "string", enum: ["skill", "prompt", "preset"] },
              content: str,
            },
            async (a, signal) => {
              const name = required(a.name, 50),
                content = required(a.content, 12000);
              check(
                ["prompt", "skill", "preset"].includes(a.type),
                "不支持的扩展类型",
              );
              await this.ask(
                s,
                "新建扩展",
                name + " · " + a.type + "\n" + content,
                signal,
              );
              signal?.throwIfAborted();
              check(
                !db.all("plugins").some((p) => p.name === name),
                "名称已存在",
              );
              db.put("plugins", {
                id: uuid(),
                type: a.type,
                name,
                content,
                enabled: false,
              });
              this.emit("refresh", {});
              return "Saved disabled";
            },
          ),
        );
      }
      if (s.profile === "batch") {
        items.push(
          tool(
            "batch_read",
            "Run up to 10 read-only inspections sequentially. Results retain input order.",
            {
              operations: {
                type: "array",
                minItems: 1,
                maxItems: 10,
                items: {
                  type: "object",
                  properties: {
                    op: { type: "string", enum: ["read", "glob", "grep"] },
                    value: str,
                  },
                  required: ["op", "value"],
                },
              },
            },
            (a, signal) => {
              check(
                Array.isArray(a.operations) &&
                  a.operations.length >= 1 &&
                  a.operations.length <= 10,
                "仅允许 1–10 个操作",
              );
              return a.operations.map((op: { op: string; value: string }) => {
                signal?.throwIfAborted();
                const value = required(op.value, 512);
                try {
                  if (op.op === "read") return read(root, value).slice(0, 2600);
                  if (op.op === "glob") return find(root, value).slice(0, 24);
                  if (op.op === "grep")
                    return find(root, "**/*", value).slice(0, 8);
                  throw Error("未知操作");
                } catch (e) {
                  return { error: e.message };
                }
              });
            },
          ),
        );
      }
      for (const p of db
        .all("plugins")
        .filter((p) => p.enabled && p.type === "mcp")) {
        try {
          const conn = await this.mcp.connect(p, root);
          for (const t of await conn.ready) {
            const name = "mcp__" + p.name + "__" + t.name;
            items.push({
              name,
              label: name,
              description: t.description || t.name,
              parameters: t.inputSchema,
              execute: async (_, args, signal) => {
                await this.ask(
                  s,
                  "MCP · " + name,
                  JSON.stringify(args, null, 2),
                  signal,
                );
                const result = await conn.call(
                  "tools/call",
                  { name: t.name, arguments: args },
                  signal,
                );
                const text = textOf(result);
                check(!result.isError, text || "工具失败");
                return {
                  content: [{ type: "text", text: text.slice(0, 30000) }],
                  details: {},
                };
              },
            });
          }
        } catch (e) {
          this.emit("warning", { message: p.name + " " + e.message });
        }
      }
    }
    if (s.profile === "chat") return [];
    if (s.profile === "minimal")
      return items.filter((t) => ["read", "read_image"].includes(t.name));
    return items;
  }
  abort(id: string) {
    const run = this.active.get(id);
    if (run) {
      run.cancel = true;
      run.agent?.abort();
    }
  }
  async run(id: string, input: Prompt, jobWake = false, scheduled = false) {
    const s = this.session(id);
    if ((scheduled || jobWake) && s.permission !== "read") s.permission = "ask";
    const text = required(input.text);
    if (input.requestId && s.requestId === input.requestId) return;
    if (!jobWake) this.wakes.delete(id);
    const running = this.active.get(id);
    if (running) {
      check(!running.workflow, "工作流运行中，请等待或停止");
      check(running.agent && !input.images?.length, "正在启动，请稍后再试");
      const msg: UserMessage = {
        role: "user",
        content: [{ type: "text", text }],
        timestamp: Date.now(),
      };
      if (input.steer) {
        this.jobs.interruptWait(id);
        this.children.signal(id);
        running.agent.steer(msg);
      } else running.agent.followUp(msg);
      this.emit("queued", { sid: id, text });
      return;
    }
    const run: Running = {};
    this.active.set(id, run);
    const model = this.db.get("models", s.model);
    this.update(id, {
      status: "running",
      error: "",
      requestId: input.requestId,
      title: s.title === "新会话" ? text.split("\n")[0].slice(0, 40) : s.title,
    });
    let before: Snapshot | undefined;
    let cwd: string;
    let steps = 0,
      usage = s.usage || 0;
    try {
      const root = this.db.folder(s.space);
      cwd = root;
      if (
        !s.parent &&
        s.profile !== "chat" &&
        s.mode !== "plan" &&
        s.permission !== "read"
      )
        before = await workspaceSnapshot(root);
      const prefs: Partial<Settings> =
        this.db.get("settings", "global", true) || {};
      const plugins = this.db
        .all("plugins")
        .filter((p) => p.enabled && p.type === "prompt")
        .map((p) => p.content);
      const rules =
        !["chat", "minimal"].includes(s.profile) &&
        existsSync(secure(root, "AGENTS.md"))
          ? read(root, "AGENTS.md").slice(0, 10000)
          : "";
      const system = [
        s.profile === "chat"
          ? "You are Pi. Answer in the user's language. No implicit workspace access is available."
          : "You are Pi, a coding assistant. Answer in the user language. Use tools for files. Never claim an action that was not executed. Paths relative to the workspace.",
        s.mode === "plan"
          ? "Read-only planning. Propose steps; do not modify files."
          : "",
        s.parent && s.agentName
          ? "You are " +
            s.agentName +
            ", delegated by lead. Your final reply is sent back to lead."
          : "",
        prefs.system,
        s.preset,
        s.goal && !s.goalPaused
          ? "Goal: " +
            s.goal +
            ". When achieved, call update_goal with an empty string."
          : "",
        teamRoot(this, s).team &&
        s.profile !== "minimal" &&
        s.profile !== "chat"
          ? "Your team name is " +
            (s.parent ? s.agentName || s.id : "lead") +
            ". Use team_task_list and team_task_get, then team_task_update with the latest expected_revision to claim ready tasks and complete your work. On conflict read again. Only lead can reassign by agent name. Write scopes warn of overlap and grant no permissions. Board changes never wake agents. Use send_message to start work and wait_agent for delegated results when available."
          : "",
        s.todos.length ? "Checklist: " + JSON.stringify(s.todos) : "",
        ...plugins,
        rules,
      ]
        .filter(Boolean)
        .join("\n");
      const history = safeHistory(this.db.history(id).slice(s.cut || 0));
      if (s.summary)
        history.unshift({
          role: "user",
          content: "前文摘要\n" + s.summary,
          timestamp: Date.now(),
        });
      const tools = await this.tools(s, model);
      check(!run.cancel, "已停止");
      const agent = createAgent(model, {
        system,
        history,
        tools,
        thinking: s.thinking,
        finishTurn: ({ toolResults }) => {
          steps++;
          if (steps >= (prefs.steps || 24)) {
            if (toolResults.length) run.error = "已达到最大步骤数";
            return { action: "end" };
          }
        },
      });
      run.agent = agent;
      const starts = new Map<string, number>();
      agent.subscribe((e) => {
        if (e.type === "message_start" && e.message.role === "assistant")
          starts.set("assistant", performance.now());
        if (e.type === "tool_execution_start")
          starts.set("tool:" + e.toolCallId, performance.now());
        if (e.type === "message_update") {
          const a = e.assistantMessageEvent;
          if (a.type === "text_delta" || a.type === "thinking_delta") {
            const key = a.type === "text_delta" ? "text" : "thinking";
            run[key] = (run[key] || "") + a.delta;
            this.emit("delta", { sid: id, key, chunk: a.delta });
          }
        }
        if (e.type === "message_end") {
          const m = e.message;
          if (m.role === "assistant") {
            usage += m.usage?.totalTokens || 0;
            run.text = "";
            run.thinking = "";
            if (m.stopReason === "error")
              run.error = m.errorMessage || "模型调用失败";
          }
          const key = m.role === "toolResult" ? "tool:" + m.toolCallId : m.role;
          const start = starts.get(key);
          const record =
            start === undefined
              ? m
              : { ...m, durationMs: Math.round(performance.now() - start) };
          starts.delete(key);
          this.db.append(id, record);
          this.emit("message", { sid: id, message: record });
        }
        if (e.type === "tool_execution_start")
          this.emit("tool", { sid: id, name: e.toolName });
      });
      check(!input.images?.length || model.vision, "请选择支持图片的模型");
      await agent.prompt(text, input.images);
      for (let round = 1; round < (s.goalRounds || 1); round++) {
        const current = this.session(id);
        if (
          run.cancel ||
          run.error ||
          !current.goal ||
          current.goalPaused ||
          s.mode === "plan" ||
          s.parent ||
          steps >= (prefs.steps || 24)
        )
          break;
        await agent.prompt(
          "继续推进目标，完成后清除目标。当前目标：" + current.goal,
        );
      }
    } catch (e) {
      run.error = e.message;
    } finally {
      const gitChanges = before
        ? compare(before, await workspaceSnapshot(cwd))
        : [];
      this.active.delete(id);
      this.update(id, {
        gitChanges,
        status: run.cancel ? "aborted" : run.error ? "error" : "done",
        usage,
        steps,
        error: run.cancel ? "" : run.error || "",
      });
      this.emit("finished", { sid: id });
      setImmediate(() => this.notifyOwner(id));
    }
  }
  async compact(id: string) {
    const s = this.session(id);
    check(!this.active.has(id), "会话运行中");
    const list = this.db.history(id);
    check(list.length, "会话为空");
    const summary = await complete(
      this.db.get("models", s.model),
      "总结对话，保留任务、文件、决策及待办。",
      [
        s.summary,
        ...list.slice(s.cut || 0).map((m) => m.role + ": " + textOf(m)),
      ]
        .join("\n")
        .slice(-36000),
      AbortSignal.timeout(120000),
    );
    check(
      !this.active.has(id) && this.db.history(id).length === list.length,
      "会话已变化",
    );
    this.update(id, { summary, cut: list.length });
  }
}
