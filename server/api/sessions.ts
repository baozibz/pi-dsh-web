import type { Engine } from "../engine.ts";
import type { Commands } from "./commands.ts";
import { validProfile } from "../../shared/catalog.ts";
import type { State, Session, Prompt } from "../../shared/types.ts";
import { check, required } from "../store.ts";
import { conversation } from "../import.ts";
import { teamTask, writeItem } from "../team.ts";
import { backend, listBackends } from "../backends.ts";

function parsePrompt(a: Record<string, unknown>): Prompt {
  const prompt: Prompt = { text: required(a.text) };
  const { images, steer, requestId } = a;
  if (steer !== undefined) {
    check(typeof steer === "boolean", "引导选项无效");
    prompt.steer = steer;
  }
  if (requestId !== undefined) {
    check(
      typeof requestId === "string" &&
        requestId.trim() &&
        requestId.length <= 128,
      "请求标识无效",
    );
    prompt.requestId = requestId;
  }
  if (images !== undefined) {
    check(
      Array.isArray(images) &&
        images.length <= 6 &&
        images.every(
          (i) =>
            i &&
            i.type === "image" &&
            typeof i.mimeType === "string" &&
            /^image\/(png|jpeg|webp|gif)$/.test(i.mimeType) &&
            typeof i.data === "string",
        ),
      "附件格式不支持",
    );
    prompt.images = images;
  }
  return prompt;
}
export function sessionCommands(engine: Engine) {
  const { db, emit } = engine;
  const getSession = (id: string) => engine.session(id);
  function snapshot(): State {
    const backends = listBackends();
    return {
      backends,
      openCodeEnabled: backends.some((b) => b.id === "opencode" && b.enabled),
      jobCounts: engine.jobs.counts(),
      spaces: db.all("spaces"),
      sessions: db
        .all("sessions")
        .sort(
          (a, b) => Number(!!b.pin) - Number(!!a.pin) || b.updated - a.updated,
        ),
      models: db
        .all("models")
        .sort(
          (a, b) =>
            Number(b.id === process.env.PI_CODEX_MODEL) -
            Number(a.id === process.env.PI_CODEX_MODEL),
        )
        .map(({ key, ...m }) => ({
          ...m,
          secured: !!key || m.source === "codex",
        })),
      plugins: db.all("plugins"),
      extensions: engine.extensions.list(),
      extensionWarnings: engine.extensions.warnings,
      tasks: db.all("tasks"),
      settings: db.get("settings", "global", true) || {},
      platform: process.platform,
      approvals: engine.approvals.list(),
    };
  }

  return {
    state: snapshot,
    history(a) {
      const { id } = a;
      const s = getSession(id);
      return {
        session: s,
        messages: db.history(id),
        queue: engine.queue(id),
        live: engine.live(id),
        changes: db.changeSummaries(id),
      };
    },
    search(a) {
      return db.search(required(a.q, 500));
    },
    child(a) {
      const { id } = a;
      const parent = getSession(id);
      check(!parent.parent, "不支持嵌套委派");
      const child = engine.childSession(
        parent,
        required(a.text),
        a.fork,
        a.model || parent.model,
      );
      engine
        .run(child.id, { text: a.text })
        .catch((e) => emit("warning", { message: e.message }));
      return child;
    },
    workflow(a) {
      const { id } = a;
      const s = getSession(id);
      check(!s.parent && s.mode !== "plan", "请在标准主会话执行");
      engine.requireIdle(id);
      const steps = a.steps;
      check(
        Array.isArray(steps) && steps.length && steps.length <= 6,
        "需要 1 至 6 个步骤",
      );
      steps.forEach((step) => required(step, 2000));
      return engine.startWorkflow(s, steps);
    },
    new(a) {
      const { space } = a;
      return engine.create({ ...a, space, parent: undefined });
    },
    import(a) {
      const { space } = a;
      check(
        Array.isArray(a.files) && a.files.length > 0 && a.files.length <= 250,
        "一次可导入 1 至 250 个会话",
      );
      const imports = a.files.map((file) => conversation(file, a.model));
      return imports.map(({ title, messages }) => {
        const s = engine.create({ title, space, model: a.model });
        db.replace(s.id, messages);
        return s.id;
      });
    },
    team_task_create(a) {
      return teamTask(engine, getSession(a.id), "team_task_create", a);
    },
    team_task_list(a) {
      return teamTask(engine, getSession(a.id), "team_task_list", a);
    },
    team_task_get(a) {
      return teamTask(engine, getSession(a.id), "team_task_get", a);
    },
    team_task_update(a) {
      return teamTask(engine, getSession(a.id), "team_task_update", a);
    },
    board(a) {
      const { id } = a;
      return writeItem(engine, getSession(id), a.item);
    },
    feedback(a) {
      const { id } = a;
      const session = getSession(id);
      const feedback = session.feedback || {};
      check(db.history(id)[a.index]?.role === "assistant", "只能评价模型回复");
      if (a.rating === "clear") delete feedback[a.index];
      else {
        check(["good", "bad"].includes(a.rating), "无效评价");
        feedback[a.index] = {
          rating: a.rating,
          detail: String(a.detail || "").slice(0, 2000),
        };
      }
      return engine.update(id, { feedback });
    },
    update(a) {
      const { id } = a;
      const attrs: Partial<Session> = {};
      for (const key of [
        "title",
        "pin",
        "archived",
        "goal",
        "goalPaused",
        "goalRounds",
        "team",
        "preset",
        "profile",
        "sessionFeedback",
        "backend",
        "model",
        "permission",
        "mode",
        "thinking",
        "todos",
      ])
        if (Object.hasOwn(a, key)) Object.assign(attrs, { [key]: a[key] });
      if ("title" in attrs) attrs.title = required(attrs.title, 120);
      if ("team" in attrs)
        check(
          !getSession(id).parent && typeof attrs.team === "boolean",
          "仅主会话可切换团队协作",
        );
      if ("profile" in attrs) check(validProfile(attrs.profile), "未知预设");
      if ("sessionFeedback" in attrs)
        attrs.sessionFeedback = String(attrs.sessionFeedback).slice(0, 3000);
      if ("backend" in attrs) attrs.backend = backend(attrs.backend);
      if ("model" in attrs) db.get("models", attrs.model);
      if ("mode" in attrs)
        check(["plan", "normal"].includes(attrs.mode), "模式无效");
      if ("permission" in attrs)
        check(
          ["ask", "workspace", "read", "full"].includes(attrs.permission),
          "权限无效",
        );
      if ("goalRounds" in attrs)
        check(
          Number.isInteger(attrs.goalRounds) &&
            attrs.goalRounds >= 1 &&
            attrs.goalRounds <= 5,
          "目标轮数为 1–5",
        );
      if (
        [
          "model",
          "permission",
          "mode",
          "thinking",
          "preset",
          "profile",
          "backend",
        ].some((k) => k in attrs)
      )
        engine.requireIdle(id);
      return engine.update(id, attrs);
    },
    remove(a) {
      const { id } = a;
      engine.requireIdle(id);
      check(!db.all("sessions").some((x) => x.parent === id), "请先处理子会话");
      check(
        !db.all("tasks").some((t) => t.targetSession === id),
        "请先移除或改投关联的自动化任务",
      );
      engine.jobs.clearSession(id);
      db.replace(id, []);
      db.del("promptRequests", id);
      db.clearChanges(id);
      db.del("sessions", id);
      emit("sessions", { id });
      return;
    },
    fork(a) {
      const { id } = a;
      const s = getSession(id);
      const copy = engine.create({
        ...s,
        title: "分支 · " + s.title,
        permission: s.permission === "full" ? "ask" : s.permission,
        parent: undefined,
      });
      db.replace(copy.id, db.history(id).slice(0, a.until));
      return copy;
    },
    truncate(a) {
      const { id } = a;
      engine.requireIdle(id);
      const msgs = db.history(id);
      check(msgs[a.index]?.role === "user", "只能从用户消息回退");
      db.replace(id, msgs.slice(0, a.index));
      return engine.update(id, {
        feedback: Object.fromEntries(
          Object.entries(getSession(id).feedback || {}).filter(
            ([n]) => Number(n) < a.index,
          ),
        ),
        cut: 0,
        summary: "",
        error: "",
        status: "idle",
      });
    },
    compact(a) {
      const { id } = a;
      return engine.compact(id);
    },
    prompt(a) {
      const { id } = a;
      getSession(id);
      const prompt = parsePrompt(a);
      if (engine.isRunning(id)) return engine.run(id, prompt);
      engine
        .run(id, prompt)
        .catch((e) => emit("warning", { message: e.message }));
      return { accepted: true };
    },
    stop(a) {
      const { id } = a;
      return engine.abort(id);
    },
    answer(a) {
      const { id } = a;
      engine.approvals.answer(id, a.ok === true, a.answer);
      return;
    },
    task(a) {
      return engine.automation.save(a);
    },
    taskAction(a) {
      const { id } = a;
      return engine.automation.action(id, a.action);
    },
  } satisfies Commands;
}
