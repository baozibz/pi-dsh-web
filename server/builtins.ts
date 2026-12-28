import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { Engine } from "./engine.ts";
import type { Session, Settings } from "../shared/types.ts";
import type { ExtensionSpec } from "../shared/extensions.ts";
import type { Profile } from "../shared/catalog.ts";
import { check, required, uuid, find, read, textOf } from "./store.ts";
import { tool } from "./tool.ts";

const str = { type: "string" },
  flag = { type: "boolean" };
interface Builtin extends ExtensionSpec {
  create(
    engine: Engine,
    s: Session,
    root: string,
  ): AgentTool[] | Promise<AgentTool[]>;
}
const normal: Profile[] = ["standard", "batch", "extensions"];
function define(
  id: string,
  name: string,
  description: string,
  available: Profile[],
  create: Builtin["create"],
): Builtin {
  return {
    id,
    name,
    description,
    available,
    create,
    source: "builtin",
    version: "1",
    defaults: {},
  };
}

async function approve(
  engine: Engine,
  id: string,
  s: Session,
  kind: string,
  detail: string,
  signal: AbortSignal,
) {
  await engine.ask(s, kind, detail, signal);
  signal?.throwIfAborted();
  check(engine.extensions.allowed(id, s), "该工具组已停用");
}

export const builtins = [
  define(
    "shell",
    "命令与后台任务",
    "运行命令，查询输出和终止后台任务。精简模式只保留命令工具。",
    [...normal, "minimal"],
    (engine, s, root) => [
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
            await approve(
              engine,
              "shell",
              s,
              background ? "后台执行命令" : "执行命令",
              a.command,
              signal,
            );
          return engine.jobs.execute(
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
          engine.jobs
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
          engine.jobs.read(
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
          const job = engine.jobs
            .roster(s.space, s.id, true)
            .find((j) => j.id === id);
          check(job, "找不到当前会话的后台任务");
          if (job.code === null)
            await approve(
              engine,
              "shell",
              s,
              "终止任务",
              job.label + "\n" + id,
              signal,
            );
          signal?.throwIfAborted();
          return engine.jobs.stop(
            id,
            s.space,
            s.id,
            a.reason || "模型请求停止",
            true,
          );
        },
        [],
      ),
    ],
  ),
  define(
    "schedule",
    "定时任务",
    "让模型查询、创建和修改自动化任务。停用后已有计划仍按时运行。",
    normal,
    (engine, s) => {
      const db = engine.db;
      return [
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
            await approve(
              engine,
              "schedule",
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
              engine.emit("tasks", {});
              return { deleted: old.id };
            }
            return engine.saveTask({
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
            await approve(
              engine,
              "schedule",
              s,
              "创建自动化任务",
              JSON.stringify(a),
              signal,
            );
            signal?.throwIfAborted();
            return engine.saveTask({
              ...a,
              id: undefined,
              name: a.title || a.name,
              space: s.space,
              model: s.model,
              backend: s.backend,
              profile: s.profile,
              targetSession: a.target === "this_session" ? s.id : undefined,
            });
          },
          ["prompt"],
        ),
      ];
    },
  ),
  define(
    "network",
    "网页访问与搜索",
    "允许模型申请访问网页。搜索还需要在偏好设置中配置服务。",
    [...normal, "chat"],
    (engine, s) => {
      const settings: Partial<Settings> =
        engine.db.get("settings", "global", true) || {};
      const items: AgentTool[] = [];
      if (settings.fetchEnabled !== false)
        items.push(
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
              await approve(engine, "network", s, "访问网址", url.href, signal);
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
              await approve(
                engine,
                "network",
                s,
                "搜索网页",
                url.host + " · " + a.query,
                signal,
              );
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
      return items;
    },
  ),
  define(
    "creator",
    "创建文本扩展",
    "经批准创建停用的技能、角色或全局指令。",
    ["extensions"],
    (engine, s) => {
      const db = engine.db;
      return [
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
            await approve(
              engine,
              "creator",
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
            engine.emit("refresh", {});
            return "Saved disabled";
          },
        ),
      ];
    },
  ),
  define(
    "batch",
    "批量读取",
    "一次按顺序运行最多十条文件读取和检索操作。",
    ["batch"],
    (_engine, _s, root) => [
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
    ],
  ),
  define(
    "mcp",
    "MCP 工具桥接",
    "连接已启用的 MCP 服务，逐次审批模型调用。",
    normal,
    async (engine, s, root) => {
      const db = engine.db,
        items: AgentTool[] = [];
      for (const p of db
        .all("plugins")
        .filter((p) => p.enabled && p.type === "mcp")) {
        try {
          const conn = await engine.mcp.connect(p, root);
          for (const t of await conn.ready) {
            const name = "mcp__" + p.name + "__" + t.name;
            items.push({
              name,
              label: name,
              description: t.description || t.name,
              parameters: t.inputSchema,
              execute: async (_, args, signal) => {
                await approve(
                  engine,
                  "mcp",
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
          engine.emit("warning", { message: p.name + " " + e.message });
        }
      }
      return items;
    },
  ),
];
