import { validProfile } from "../shared/catalog.ts";
import type { IncomingMessage } from "node:http";
import type { Plugin, State, Session } from "../shared/types.ts";
import type { ServerResponse } from "node:http";
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { resolve, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Store,
  check,
  required,
  uuid,
  change,
  applyChange,
  read,
  list,
  secure,
  manage,
  find,
  textOf,
} from "./store.ts";
import { Engine, nextTime } from "./engine.ts";
import { conversation } from "./import.ts";
import { teamTask, writeItem } from "./team.ts";
import { configureCodex } from "./codex.ts";
import { backend, openCodeEnabled } from "./opencode.ts";
import { seedModels, validateModel, complete } from "./models.ts";
import { serveDocs } from "./docs.ts";
import { Terminals, git } from "./process.ts";

const base = fileURLToPath(new URL("../", import.meta.url));
const db = new Store(
  resolve(process.env.PI_DATA || ".data"),
  resolve(process.env.PI_WORKSPACE || ".workspace"),
);
seedModels(db);
configureCodex(db);
const clients = new Set<ServerResponse>();
function emit(event: string, data: unknown) {
  const line = "event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n";
  for (const res of clients) res.write(line);
}
const engine = new Engine(db, emit);
const host = process.env.PI_HOST || "127.0.0.1";
const token = process.env.PI_TOKEN || randomBytes(24).toString("hex");
check(
  token.length >= 16 && (host === "127.0.0.1" || !!process.env.PI_TOKEN),
  "非本机监听要求显式设置至少 16 字符的 PI_TOKEN",
);
import { Devices } from "./devices.ts";
const devices = new Devices();
function equal(a: unknown, b: string) {
  return (
    typeof a === "string" &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
function verify(req: IncomingMessage) {
  return (
    (!req.headers.origin ||
      new URL(req.headers.origin).host === req.headers.host) &&
    (equal(req.headers.authorization, "Bearer " + token) ||
      devices.authenticated(req))
  );
}
const vendor: Record<string, string> = {
  "xterm.css": "@xterm/xterm/css/xterm.css",
};
function staticFile(path: string, res: ServerResponse) {
  const name = path === "/" ? "index.html" : path.slice(1);
  check(/^[\w-]+\.(html|js|css|svg)$/.test(name), "404");
  const data = readFileSync(
    Object.hasOwn(vendor, name)
      ? join(base, "node_modules", vendor[name])
      : join(base, "web", name),
  );
  res.setHeader(
    "Content-Type",
    {
      ".html": "text/html",
      ".css": "text/css",
      ".js": "text/javascript",
      ".svg": "image/svg+xml",
    }[extname(name)] + "; charset=utf-8",
  );
  res.end(data);
}
const getSession = (id: string) => db.get("sessions", id);
function snapshot(): State {
  return {
    openCodeEnabled: openCodeEnabled(),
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
    approvals: [...engine.pending.values()].map(({ finish, ...item }) => item),
  };
}
const askIdle = (id: string) => check(!engine.active.has(id), "会话运行中");
async function api(op: string, a: Record<string, any>) {
  const { id, space, path } = a;
  const root = () => db.folder(space);
  switch (op) {
    case "state":
      return snapshot();
    case "history": {
      const s = getSession(id),
        active = engine.active.get(id);
      return {
        session: s,
        messages: db.history(id),
        live: { text: active?.text || "", thinking: active?.thinking || "" },
        changes: db
          .all("changes")
          .filter((c) => c.sid === id)
          .map(({ before, after, ...rest }) => rest),
      };
    }
    case "search":
      return db.search(required(a.q, 500));
    case "skills": {
      const dir = ".agents/skills";
      if (!existsSync(secure(root(), dir))) return [];
      return list(root(), dir)
        .filter(
          (x) => x.dir && existsSync(secure(root(), x.path + "/SKILL.md")),
        )
        .map((x) => x.name);
    }
    case "child": {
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
    }
    case "workflow": {
      const s = getSession(id);
      check(!s.parent && s.mode !== "plan", "请在标准主会话执行");
      askIdle(id);
      const steps = a.steps;
      check(
        Array.isArray(steps) && steps.length && steps.length <= 6,
        "需要 1 至 6 个步骤",
      );
      steps.forEach((step) => required(step, 2000));
      return engine.startWorkflow(s, steps);
    }
    case "new":
      return engine.create({ ...a, space, parent: undefined });
    case "import": {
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
    }
    case "team_task_create":
    case "team_task_list":
    case "team_task_get":
    case "team_task_update":
      return teamTask(engine, getSession(id), op, a);
    case "board":
      return writeItem(engine, getSession(id), a.item);
    case "feedback": {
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
    }
    case "update": {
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
        askIdle(id);
      return engine.update(id, attrs);
    }
    case "remove":
      askIdle(id);
      check(!db.all("sessions").some((x) => x.parent === id), "请先处理子会话");
      check(
        !db.all("tasks").some((t) => t.targetSession === id),
        "请先移除或改投关联的自动化任务",
      );
      engine.jobs.clearSession(id);
      db.replace(id, []);
      for (const edit of db.all("changes"))
        if (edit.sid === id) db.del("changes", edit.id);
      db.del("sessions", id);
      emit("sessions", { id });
      return;
    case "fork": {
      const s = getSession(id);
      const copy = engine.create({
        ...s,
        title: "分支 · " + s.title,
        permission: s.permission === "full" ? "ask" : s.permission,
        parent: undefined,
      });
      db.replace(copy.id, db.history(id).slice(0, a.until));
      return copy;
    }
    case "truncate": {
      askIdle(id);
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
    }
    case "compact":
      return engine.compact(id);
    case "prompt": {
      getSession(id);
      required(a.text);
      check(
        !a.images ||
          (Array.isArray(a.images) &&
            a.images.length <= 6 &&
            a.images.every(
              (i) =>
                i.type === "image" &&
                /^image\/(png|jpeg|webp|gif)$/.test(i.mimeType) &&
                typeof i.data === "string",
            )),
        "附件格式不支持",
      );
      const prompt = {
        text: a.text,
        images: a.images,
        steer: a.steer,
        requestId: a.requestId,
      };
      if (engine.active.has(id)) return engine.run(id, prompt);
      engine
        .run(id, prompt)
        .catch((e) => emit("warning", { message: e.message }));
      return { accepted: true };
    }
    case "stop":
      return engine.abort(id);
    case "answer": {
      const request = engine.pending.get(id);
      check(request, "请求已结束");
      request.finish(a.ok === true, a.answer);
      return;
    }
    case "undo": {
      const c = db.get("changes", id);
      askIdle(c.sid);
      check(!c.undone, "已经撤销");
      applyChange(db.folder(getSession(c.sid).space), {
        path: c.path,
        before: c.after,
        after: c.before,
      });
      db.put("changes", { ...c, undone: true });
      return;
    }
    case "space": {
      const dir = secure(db.root, required(a.path, 800));
      if (!existsSync(dir) && a.create) mkdirSync(dir, { recursive: true });
      check(statSync(dir).isDirectory(), "请选择目录");
      const name = required(a.name, 100);
      const result = db.put("spaces", {
        id: id ? db.get("spaces", id).id : uuid(),
        path: id ? db.get("spaces", id).path : a.path,
        name,
      });
      emit("refresh", {});
      return result;
    }
    case "unspace": {
      check(
        id !== "default" &&
          ![...db.all("sessions"), ...db.all("tasks")].some(
            (s) => s.space === id,
          ),
        "请先清理关联会话、任务。默认工作区不可移除",
      );
      db.del("spaces", id);
      emit("refresh", {});
      return;
    }
    case "files":
      return list(root(), path);
    case "find":
      return find(root(), a.pattern || "**/*", a.q, a.filename);
    case "read":
      return { text: read(root(), path) };
    case "image":
      return { data: read(root(), path, true).toString("base64") };
    case "save": {
      const c = change(root(), path, a.text);
      check(c.before === a.original, "文件内容已变化，请刷新");
      applyChange(root(), c);
      return;
    }
    case "file":
      return manage(root(), a.action, path, a.to);
    case "git":
      return { output: await git(root(), a.action) };
    case "jobs":
    case "kill":
    case "job": {
      const sid = a.sid || "";
      if (sid) check(getSession(sid).space === space, "会话不在当前工作区");
      if (op === "kill") return engine.jobs.stop(id, space, sid);
      if (op === "jobs") return engine.jobs.list(space, sid);
      return {
        id: engine.jobs.start(root(), space, a.command, { sid }).info.id,
      };
    }
    case "task":
      return engine.saveTask(a);
    case "taskAction": {
      const t = db.get("tasks", id);
      check(!t.running, "执行中");
      if (a.action === "run") {
        check(
          !t.targetSession || !engine.active.has(t.targetSession),
          "目标会话正在执行",
        );
        engine
          .runTask(id, true)
          .catch((e) => emit("warning", { message: e.message }));
        return;
      }
      if (a.action === "remove") db.del("tasks", id);
      else {
        t.state = t.state === "on" ? "paused" : "on";
        if (t.state === "on") t.next = nextTime(t);
        db.put("tasks", t);
      }
      emit("tasks", {});
      return;
    }
    case "extension":
      return engine.extensions.change({
        id,
        action: a.action,
        revision: a.revision,
        profiles: a.profiles,
        config: a.config,
      });
    case "plugin": {
      const name = required(a.name, 50);
      const p: Plugin = {
        id: id || uuid(),
        name,
        type: a.type,
        enabled: !!a.enabled,
      };
      check(
        !db
          .all("plugins")
          .some(
            (old) =>
              old.id !== p.id && old.name === name && old.type === p.type,
          ),
        "同类插件已存在",
      );
      if (p.type === "mcp") {
        check(
          /^[a-zA-Z0-9_-]+$/.test(name) &&
            Array.isArray(a.args) &&
            a.args.every((x) => typeof x === "string"),
          "MCP 名称或参数无效",
        );
        p.command = required(a.command, 1024);
        p.args = a.args;
      } else {
        check(["prompt", "skill", "preset"].includes(a.type), "未知插件");
        p.content = required(a.content, 30000);
      }
      engine.mcp.reset(p.id);
      db.put("plugins", p);
      emit("refresh", {});
      return p;
    }
    case "pluginAction": {
      const p = db.get("plugins", id);
      engine.mcp.reset(id);
      if (a.action === "remove") db.del("plugins", id);
      else if (a.action === "probe")
        return (await (await engine.mcp.connect(p, root())).ready).map(
          (t: { name: string }) => t.name,
        );
      else db.put("plugins", { ...p, enabled: !p.enabled });
      emit("refresh", {});
      return;
    }
    case "model": {
      const model = validateModel(
        { ...a, id, endpoint: a.endpoint, context: a.context },
        db.get("models", a.id, true),
      );
      db.put("models", model);
      emit("refresh", {});
      return;
    }
    case "unmodel": {
      check(
        id !== process.env.PI_CODEX_MODEL,
        "请先在服务端关闭当前 Codex 模型",
      );
      check(
        db.all("models").length > 1 &&
          ![...db.all("sessions"), ...db.all("tasks")].some(
            (t) => t.model === id,
          ),
        "唯一模型或仍在使用",
      );
      db.del("models", id);
      emit("refresh", {});
      return;
    }
    case "probe":
      return {
        text: await complete(
          db.get("models", id),
          "Answer briefly",
          "请只回复 Pi OK",
          AbortSignal.timeout(120000),
        ),
      };
    case "searchSettings": {
      const searchCount = a.searchCount ?? 10,
        searchLimit = a.searchLimit ?? 5;
      for (const v of [searchCount, searchLimit])
        check(Number.isInteger(v) && v >= 1 && v <= 50, "搜索数量范围为 1–50");
      const searchUrl = String(a.searchUrl || "").trim();
      if (searchUrl) {
        const url = new URL(searchUrl);
        check(
          !url.username &&
            !url.password &&
            !url.search &&
            !url.hash &&
            (url.protocol === "https:" ||
              (url.protocol === "http:" &&
                [
                  "localhost",
                  "127.0.0.1",
                  "[::1]",
                  "host.docker.internal",
                  "searxng",
                ].includes(url.hostname))),
          "需要 HTTPS 或本地地址，请移除密钥和查询参数",
        );
      }
      db.put("settings", {
        ...db.get("settings", "global", true),
        id: "global",
        searchUrl,
        searchCount,
        searchLimit,
        searchEnabled: a.searchEnabled !== false,
        fetchEnabled: a.fetchEnabled !== false,
      });
      emit("refresh", {});
      return;
    }
    case "settings": {
      const steps = Number(a.steps);
      const timeout = Number(a.timeout || 600),
        outputLimit = Number(a.outputLimit || 64000);
      check(
        Number.isInteger(timeout) && timeout >= 1 && timeout <= 3600,
        "超时范围 1–3600 秒",
      );
      check(
        Number.isInteger(outputLimit) &&
          outputLimit >= 1024 &&
          outputLimit <= 500000,
        "输出范围 1024–500000 字符",
      );
      if (a.subModel) db.get("models", a.subModel);
      check(
        Number.isInteger(steps) && steps > 0 && steps <= 100,
        "步骤范围 1-100",
      );
      db.put("settings", {
        ...db.get("settings", "global", true),
        id: "global",
        system: String(a.system || "").slice(0, 12000),
        timeout,
        outputLimit,
        subModel: a.subModel || "",
        mask: !!a.mask,
        defaultProfile: validProfile(a.defaultProfile)
          ? a.defaultProfile
          : "standard",
        recommendations: a.recommendations !== false,
        steps,
      });
      engine.jobs.timeout = timeout;
      engine.jobs.outputLimit = outputLimit;
      emit("refresh", {});
      return;
    }
    default:
      throw Error("未知接口");
  }
}
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-src blob: https:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/healthz") return res.end('{"ok":true}');
    if (path === "/docs" || path.startsWith("/docs/"))
      return serveDocs(path, base, res, verify(req));
    if (!path.startsWith("/api/")) return staticFile(path, res);
    if (path !== "/api/login" && !verify(req)) {
      res.statusCode = 401;
      return res.end('{"error":"请使用启动令牌登录"}');
    }
    if (path === "/api/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "X-Accel-Buffering": "no",
      });
      res.write(": connected\n\n");
      clients.add(res);
      res.on(
        "close",
        devices.track(req, () => res.end()),
      );
      res.on("close", () => clients.delete(res));
      return;
    }
    check(
      req.method === "POST" &&
        req.headers["content-type"]?.startsWith("application/json"),
      "需要 JSON POST",
    );
    const data = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      check(size <= 16 * 1024 * 1024, "请求超过 16 MB");
      data.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(data).toString() || "{}");
    if (path === "/api/login") {
      check(equal(body.token, token), "令牌错误");
      res.setHeader("Set-Cookie", devices.login(req));
      return res.end("{}");
    }
    if (path === "/api/logout") {
      devices.logout(req);
      res.setHeader(
        "Set-Cookie",
        "pi_web=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      );
      return res.end("{}");
    }
    if (path === "/api/devices")
      return res.end(JSON.stringify(devices.list(req)));
    if (path === "/api/revoke") {
      devices.revoke(body.id);
      return res.end("{}");
    }
    if (path === "/api/terminals")
      return res.end(JSON.stringify(terminals.manage(req, devices, db, body)));
    const result = await api(path.slice(5), body);
    res.end(JSON.stringify(result ?? {}));
  } catch (e) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: e.message }));
  }
});
await engine.extensions.start();
process.once("exit", () => engine.jobs.shutdown());
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.once(signal, async () => {
    server.close();
    await engine.extensions.shutdown();
    process.exit(0);
  });
const terminals = new Terminals();
terminals.listen(server, verify, devices);
setInterval(() => engine.tick(), 2000).unref();
setInterval(() => {
  for (const c of clients) c.write(": keepalive\n\n");
}, 15000).unref();
server.listen(Number(process.env.PORT ?? 8787), host, () => {
  console.log(
    "Pi Web http://" +
      host +
      ":" +
      (server.address() as import("node:net").AddressInfo).port +
      "/" +
      (process.env.PI_TOKEN ? "" : "#token=" + token),
  );
});
