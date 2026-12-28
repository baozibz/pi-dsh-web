import { workerData, parentPort } from "node:worker_threads";
import type {
  Config,
  ExtensionContext,
  Invocation,
  Shortcut,
  ToolSpec,
} from "../shared/extensions.ts";

export interface Start {
  id: string;
  entry: string;
  config: Config;
}
export interface Contributions {
  tools: ToolSpec[];
  commands: Shortcut[];
  prompts: string[];
}
export type Request =
  | {
      op: "call";
      call: number;
      name: string;
      args: Config;
      context: Omit<Invocation, "signal">;
    }
  | { op: "cancel"; call: number }
  | { op: "dispose" };
export type Response =
  | { op: "ready"; contributions: Contributions }
  | { op: "result"; call: number; error?: string; text?: string }
  | { op: "disposed" };

const { id, entry, config }: Start = workerData;
const send = (message: Response) => parentPort.postMessage(message);
const contributions: Contributions = { tools: [], commands: [], prompts: [] };
const handlers = new Map<string, Parameters<ExtensionContext["tool"]>[1]>();
const cleanup: Array<() => unknown> = [];
const calls = new Map<number, AbortController>();
let open = true;
function validate(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}
function short(text: unknown, max: number): text is string {
  return (
    typeof text === "string" && text.trim().length > 0 && text.length <= max
  );
}
function identifier(name: string) {
  return (
    typeof name === "string" &&
    /^[a-z][a-z0-9_]{0,27}$/.test(name) &&
    !name.includes("__") &&
    name !== "constructor"
  );
}
const ctx: ExtensionContext = {
  id,
  config: Object.freeze(config),
  tool(spec, run) {
    validate(
      open &&
        identifier(spec.name) &&
        !handlers.has(spec.name) &&
        typeof run === "function" &&
        handlers.size < 24,
      "工具重名、名称无效或超出注册限制",
    );
    validate(
      short(spec.description, 1200) &&
        spec.parameters &&
        typeof spec.parameters === "object" &&
        !Array.isArray(spec.parameters),
      "工具定义无效",
    );
    const parameters: ToolSpec["parameters"] = {};
    for (const [key, p] of Object.entries(spec.parameters)) {
      validate(
        identifier(key) &&
          ["string", "boolean", "integer", "number"].includes(p.type) &&
          (p.description === undefined || short(p.description, 500)),
        "参数定义无效 " + key,
      );
      parameters[key] = {
        type: p.type,
        ...(p.description ? { description: p.description } : {}),
      };
    }
    handlers.set(spec.name, run);
    contributions.tools.push({
      name: spec.name,
      description: spec.description,
      parameters,
    });
  },
  command(c) {
    validate(
      open &&
        identifier(c.name) &&
        short(c.title, 40) &&
        short(c.prompt, 4000) &&
        contributions.commands.length < 8 &&
        !contributions.commands.some((x) => x.name === c.name),
      "无效或重复的快捷指令",
    );
    contributions.commands.push({
      name: c.name,
      title: c.title,
      prompt: c.prompt,
    });
  },
  prompt(text) {
    validate(
      open && short(text, 4000) && contributions.prompts.length < 4,
      "提示词超长或注册已结束",
    );
    contributions.prompts.push(text);
  },
  onDispose(fn) {
    validate(open && typeof fn === "function", "无效的清理函数");
    cleanup.push(fn);
  },
};

async function dispose() {
  for (const c of calls.values()) c.abort();
  for (const fn of cleanup.reverse()) {
    try {
      await fn();
    } catch {
      /* Continue releasing other resources. */
    }
  }
}
try {
  const mod = await import(entry);
  validate(
    typeof mod.default === "function",
    "插件需默认导出 activate(ctx) 函数",
  );
  await mod.default(ctx);
  open = false;
  validate(
    handlers.size ||
      contributions.commands.length ||
      contributions.prompts.length,
    "插件没有注册任何功能",
  );
} catch (error) {
  await dispose();
  throw error;
}
parentPort.on("message", async (m: Request) => {
  if (m.op === "dispose") {
    await dispose();
    send({ op: "disposed" });
    return;
  }
  if (m.op === "cancel") return calls.get(m.call)?.abort();
  const controller = new AbortController();
  calls.set(m.call, controller);
  try {
    const run = handlers.get(m.name);
    validate(run, "工具不存在");
    const value = await run(m.args, {
      ...m.context,
      signal: controller.signal,
    });
    const text =
      typeof value === "string" ? value : JSON.stringify(value ?? "OK");
    send({ op: "result", call: m.call, text: text.slice(0, 30000) });
  } catch (e) {
    send({ op: "result", call: m.call, error: String(e).slice(0, 1000) });
  } finally {
    calls.delete(m.call);
  }
});
send({ op: "ready", contributions });
