import type { Message } from "@earendil-works/pi-ai";
import type { Session, StepResult, Live, Prompt } from "../shared/types.ts";
import type { Emit } from "../shared/events.ts";
import type { SessionAgent } from "./agent.ts";
import type { RunSource } from "./ports.ts";
import { isReadOnly } from "../shared/access.ts";
import { validProfile } from "../shared/catalog.ts";
import { backend, resolveBackend } from "./backends.ts";
import { prepareContext, safeHistory } from "./context.ts";
import { complete } from "./models.ts";
import { buildTools } from "./tools/index.ts";
import { Store, check, uuid, required, textOf } from "./store.ts";
import {
  snapshot as workspaceSnapshot,
  compare,
  type Snapshot,
} from "./worktree.ts";
import { teamRoot } from "./team.ts";
import { Extensions } from "./extensions.ts";
import { ChildAgents } from "./agents.ts";
import { Jobs } from "./jobs.ts";
import { Mcp } from "./process.ts";
import { Automation } from "./automation.ts";
import { Approvals } from "./approvals.ts";
import { PromptQueue } from "./prompt-queue.ts";

type Phase =
  | { kind: "starting" }
  | { kind: "chat"; agent: SessionAgent }
  | { kind: "workflow"; controller: AbortController }
  | { kind: "finishing" };
interface Running {
  phase: Phase;
  live: Live;
  queue: PromptQueue;
  done: PromiseWithResolvers<void>;
  cancel?: boolean;
  error?: string;
}
export class Engine {
  private readonly active = new Map<string, Running>();
  private stopping = false;
  readonly approvals: Approvals;
  readonly automation: Automation;
  readonly db: Store;
  readonly emit: Emit;
  readonly jobs = new Jobs();
  readonly children = new ChildAgents(this);
  readonly mcp = new Mcp();
  readonly extensions: Extensions;
  constructor(store: Store, emit: Engine["emit"]) {
    this.db = store;
    this.emit = emit;
    this.approvals = new Approvals(emit);
    this.automation = new Automation(this);
    this.extensions = new Extensions(store, () => emit("refresh", {}));
    const settings = store.get("settings", "global", true);
    this.jobs.timeout = settings?.timeout ?? 600;
    this.jobs.outputLimit = settings?.outputLimit ?? 64000;

    this.jobs.notify = (space, sid) =>
      emit("jobs", { space, sid, counts: this.jobs.counts() });
    this.jobs.settled = (sid) => {
      this.children.signal(sid);
      this.notifyOwner(sid);
    };
    for (const s of store.all("sessions"))
      if (s.status === "running") this.update(s.id, { status: "interrupted" });
  }
  isRunning(id: string) {
    return this.active.has(id);
  }
  async shutdown() {
    this.stopping = true;
    const draining = Array.from(
      this.active.values(),
      (run) => run.done.promise,
    );
    for (const id of this.active.keys()) this.abort(id);
    this.jobs.shutdown();
    await Promise.all(draining);
    this.mcp.shutdown();
    await this.extensions.shutdown();
  }
  requireIdle(id: string) {
    check(!this.isRunning(id), "会话运行中");
  }
  private begin(
    id: string,
    phase: Phase,
    attrs: Partial<Session>,
    requestId?: string,
  ): Running {
    this.requireIdle(id);
    check(!this.stopping, "服务正在关闭");
    const run: Running = {
      phase,
      live: {},
      queue: new PromptQueue(requestId),
      done: Promise.withResolvers<void>(),
    };
    this.active.set(id, run);
    try {
      this.update(id, { ...attrs, status: "running", error: "" });
      return run;
    } catch (error) {
      this.active.delete(id);
      run.done.resolve();
      throw error;
    }
  }
  private finish(id: string, run: Running, attrs: Partial<Session> = {}) {
    this.active.delete(id);
    run.done.resolve();
    this.update(id, {
      ...attrs,
      status: run.cancel ? "aborted" : run.error ? "error" : "done",
      error: run.cancel ? "" : run.error || "",
    });
    this.emit("finished", { sid: id });
    // Child reports and job notices may have arrived during either kind of run.
    setImmediate(() => this.notifyOwner(id));
  }
  queue(id: string) {
    const run = this.active.get(id);
    return run?.phase.kind === "chat" && !run.cancel
      ? run.queue.snapshot()
      : [];
  }
  live(id: string): Live {
    const live = this.active.get(id)?.live;
    return { text: live?.text || "", thinking: live?.thinking || "" };
  }
  private wakes = new Map<string, number>();
  notifyOwner(sid: string) {
    if (this.stopping || this.active.has(sid)) return;
    const owner = this.db.get("sessions", sid, true);
    const notices = this.jobs.takeNotices(sid);
    const jobs =
      owner && this.extensions.allowed("shell", owner) ? notices : [];
    const reports = this.children.take(sid);
    if (!jobs.length && !reports.length) return;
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
    this.run(sid, { text }, "wake").catch((e) =>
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
      backend: backend(args.backend),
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

    const run = this.begin(
      s.id,
      { kind: "workflow", controller },
      { workflow: { steps, outputs: [] } },
    );
    this.workflow(s, steps, controller.signal, true)
      .then((outputs) => {
        const failure = outputs.find((o) => o.status !== "done");
        if (failure) run.error = failure.result || "工作流未完成";
      })
      .catch((e) => {
        run.error = e.message;
      })
      .finally(() => this.finish(s.id, run));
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

  abort(id: string) {
    const run = this.active.get(id);
    if (!run || run.phase.kind === "finishing") return;
    run.cancel = true;
    if (run.phase.kind === "chat") run.phase.agent.abort();
    if (run.phase.kind === "workflow") run.phase.controller.abort();
  }
  async run(id: string, input: Prompt, source: RunSource = "interactive") {
    const s = this.session(id);
    if (source !== "interactive" && s.permission !== "read")
      s.permission = "ask";
    const text = required(input.text);
    const running = this.active.get(id);
    if (
      input.requestId &&
      (s.requestId === input.requestId ||
        (!running?.cancel && running?.queue.has(input.requestId)) ||
        this.db.recentPromptIds(id).includes(input.requestId))
    )
      return;
    if (source !== "wake") this.wakes.delete(id);
    if (running) {
      const phase = running.phase;
      check(phase.kind !== "workflow", "工作流运行中，请等待或停止");
      check(
        !running.cancel && phase.kind !== "finishing",
        "正在结束，请稍后再试",
      );
      check(
        phase.kind === "chat" && !input.images?.length,
        "正在启动或附件不可排队，请稍后再试",
      );
      const preview = running.queue.add(phase.agent, {
        text,
        steer: !!input.steer,
        requestId: input.requestId,
      });
      if (input.steer) {
        this.jobs.interruptWait(id);
        this.children.signal(id);
      }
      this.emit("queued", { sid: id, text: preview, queue: this.queue(id) });
      return;
    }

    const run = this.begin(
      id,
      { kind: "starting" },
      {
        title:
          s.title === "新会话" ? text.split("\n")[0].slice(0, 40) : s.title,
      },
      input.requestId,
    );
    let before: Snapshot | undefined;
    let lastRequestId = s.requestId;
    let cwd: string;
    let steps = 0,
      usage = s.usage || 0;
    try {
      const model = this.db.get("models", s.model);
      const adapter = resolveBackend(s.backend);
      const root = this.db.folder(s.space);
      cwd = root;
      if (!isReadOnly(s) && s.profile !== "chat")
        before = await workspaceSnapshot(root);
      check(!run.cancel, "已停止");
      const { history, system, limit } = prepareContext({
        db: this.db,
        session: s,
        root,
        name: adapter.name,
        team: !!teamRoot(this, s).team,
        extensions: this.extensions.prompts(s),
      });
      const tools = await buildTools(this, s, root, !!model.vision);
      check(!run.cancel, "已停止");
      const delta = (key: "thinking" | "text", chunk: string) => {
        run.live[key] = (run.live[key] || "") + chunk;
        this.emit("delta", { sid: id, key, chunk });
      };
      const record = (message: Message & { durationMs?: number }) => {
        if (message.role === "assistant") {
          usage += message.usage?.totalTokens || 0;
          run.live.text = "";
          run.live.thinking = "";
          if (message.stopReason === "error")
            run.error = message.errorMessage || "模型调用失败";
        }
        const { queued, requestId } = run.queue.take(message);
        this.db.append(id, message, requestId);
        if (requestId && !queued) lastRequestId = requestId;
        this.emit("message", {
          sid: id,
          message,
          ...(queued && { queue: this.queue(id) }),
        });
      };

      const agent = adapter.create({
        model,
        history,
        system,
        tools,
        thinking: s.thinking,
        step: () => {
          check(steps < limit, "已达到最大步骤数");
          return ++steps < limit;
        },
        tool: (name) => this.emit("tool", { sid: id, name }),
        record,
        delta,
      });
      run.phase = { kind: "chat", agent };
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
          steps >= limit
        )
          break;
        await agent.prompt(
          "继续推进目标，完成后清除目标。当前目标：" + current.goal,
        );
      }
      if (!run.cancel && !run.error && run.queue.size)
        throw Error("本轮已结束，仍有排队消息未执行，请重新发送");
    } catch (e) {
      if (!run.cancel) run.error = e.message;
    } finally {
      run.phase = { kind: "finishing" };
      const gitChanges = before
        ? compare(before, await workspaceSnapshot(cwd))
        : [];
      this.finish(id, run, {
        gitChanges,
        steps,
        usage,
        requestId: lastRequestId,
      });
    }
  }
  async compact(id: string) {
    const s = this.session(id);
    this.requireIdle(id);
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
