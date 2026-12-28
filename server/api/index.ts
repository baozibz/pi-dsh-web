import type { Engine } from "../engine.ts";
import { check } from "../store.ts";
import { sessionCommands } from "./sessions.ts";
import { workspaceCommands } from "./workspace.ts";
import { settingsCommands } from "./settings.ts";
import type { Commands } from "./commands.ts";

export function createApi(engine: Engine) {
  const handlers = new Map<string, Commands[string]>();
  for (const group of [
    sessionCommands(engine),
    workspaceCommands(engine),
    settingsCommands(engine),
  ]) {
    for (const [name, handler] of Object.entries(group)) {
      check(!handlers.has(name), "重复接口 " + name);
      handlers.set(name, handler);
    }
  }
  return async function api(op: string, input: unknown) {
    const handler = handlers.get(op);
    check(handler, "未知接口");
    check(
      input !== null && typeof input === "object" && !Array.isArray(input),
      "请求需要 JSON 对象",
    );
    return handler(input);
  };
}
