import type { Engine } from "../engine.ts";
import type { Commands } from "./commands.ts";
import { validProfile } from "../../shared/catalog.ts";
import type { Plugin } from "../../shared/types.ts";
import { check, required, uuid } from "../store.ts";
import { validateModel, complete } from "../models.ts";
export function settingsCommands(engine: Engine) {
  const { db, emit } = engine;

  return {
    extension(a) {
      const { id } = a;
      return engine.extensions.change({
        id,
        action: a.action,
        revision: a.revision,
        profiles: a.profiles,
        config: a.config,
      });
    },
    plugin(a) {
      const { id } = a;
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
    },
    async pluginAction(a) {
      const { id } = a;
      const root = () => db.folder(a.space);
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
    },
    model(a) {
      const { id } = a;
      const model = validateModel(
        { ...a, id, endpoint: a.endpoint, context: a.context },
        db.get("models", a.id, true),
      );
      db.put("models", model);
      emit("refresh", {});
      return;
    },
    unmodel(a) {
      const { id } = a;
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
    },
    async probe(a) {
      const { id } = a;
      return {
        text: await complete(
          db.get("models", id),
          "Answer briefly",
          "请只回复 Pi OK",
          AbortSignal.timeout(120000),
        ),
      };
    },
    searchSettings(a) {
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
    },
    settings(a) {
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
    },
  } satisfies Commands;
}
