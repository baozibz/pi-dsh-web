import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import {
  normalizeContext,
  validateToolArguments,
  type Message,
  type ToolCall,
  type ToolResultMessage,
  type UserMessage,
} from "@earendil-works/pi-ai";
import type { ModelConfig, Thinking } from "../shared/types.ts";
import { streamModel } from "./models.ts";
import { check, uuid } from "./store.ts";

export interface OpenCodeOptions {
  model: ModelConfig;
  thinking: Thinking;
  system: string;
  history: Message[];
  tools: AgentTool[];
  step: () => void;
  emit: (event: string, data: object) => void;
  record: (message: Message) => void;
  delta: (key: "text" | "thinking", text: string) => void;
}
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function body(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    check(length <= 32 * 1024 * 1024, "OpenCode 请求过大");
    chunks.push(chunk);
  }
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString());
  check(object(value), "OpenCode 消息格式错误");
  return value;
}

// The loopback endpoint exists only for a single ACP prompt. Both routes
// require the same short-lived capability, never a provider or web token.
export class TurnBridge {
  readonly token = randomBytes(32).toString("hex");
  private server = createServer((req, res) => {
    void this.handle(req, res);
  });
  private options: OpenCodeOptions;
  private signal: AbortSignal;
  private fail: (e: Error) => void;
  private pending: ToolCall[] = [];
  private calls = Promise.resolve();
  private running = false;
  private tools: Map<string, AgentTool>;
  private wireNames: Map<string, string>;
  private steering: UserMessage[];
  completed = false;
  constructor(
    options: OpenCodeOptions,
    signal: AbortSignal,
    steering: UserMessage[],
    fail: (e: Error) => void,
  ) {
    this.options = options;
    this.signal = signal;
    this.fail = fail;
    this.steering = steering;
    this.tools = new Map(options.tools.map((t, i) => ["tool" + i, t]));
    this.wireNames = new Map(
      [...this.tools].map(([id, t]) => [t.name, "pi_" + id]),
    );
  }
  async listen() {
    return new Promise<string>((ok, fail) => {
      this.server.once("error", fail);
      this.server.listen(0, "127.0.0.1", () => {
        const address = this.server.address();
        if (!address || typeof address === "string")
          return fail(Error("无法启动 OpenCode 桥接"));
        ok("http://127.0.0.1:" + address.port);
      });
    });
  }
  async close() {
    this.server.close();
    this.server.closeAllConnections();
    await this.calls;
  }
  private async handle(req: IncomingMessage, res: ServerResponse) {
    if (
      req.headers.authorization !== "Bearer " + this.token ||
      req.headers.origin
    ) {
      res.writeHead(401).end();
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    try {
      this.signal.throwIfAborted();
      const msg = await body(req);
      if (req.url === "/v1/chat/completions") {
        check(!this.running && !this.completed, "重复的 OpenCode 模型请求");
        this.running = true;
        try {
          await this.complete(msg, res);
        } finally {
          this.running = false;
        }
        return;
      }
      check(
        req.url === "/mcp" && typeof msg.method === "string",
        "未知桥接接口",
      );
      if (!Object.hasOwn(msg, "id")) {
        res.writeHead(202).end();
        return;
      }
      const reply = (value: object) => {
        if (!res.destroyed)
          res
            .writeHead(200, { "Content-Type": "application/json" })
            .end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...value }));
      };
      const params = object(msg.params) ? msg.params : {};
      if (msg.method === "initialize")
        reply({
          result: {
            protocolVersion: params.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: "pi", version: "1.0.0" },
          },
        });
      else if (msg.method === "tools/list")
        reply({
          result: {
            tools: [...this.tools].map(([name, t]) => ({
              name,
              description: t.description,
              inputSchema: t.parameters,
            })),
          },
        });
      else if (msg.method === "tools/call") {
        const operation = this.calls.then(async () =>
          reply({ result: await this.execute(params) }),
        );
        this.calls = operation.catch(() => {});
        await operation;
      } else if (msg.method === "ping") reply({ result: {} });
      else reply({ error: { code: -32601, message: "Unsupported method" } });
    } catch (error) {
      if (!res.headersSent) res.writeHead(400);
      res.end();
      this.fail(error instanceof Error ? error : Error("OpenCode 请求失败"));
    }
  }
  private async execute(params: Record<string, unknown>) {
    this.signal.throwIfAborted();
    const tool = typeof params.name === "string" && this.tools.get(params.name);
    check(tool, "请求了不在本轮列表里的工具");
    // Accept only original outstanding calls. A replay or altered arguments
    // must not create a new write, command, or approval.
    const index = this.pending.findIndex(
      (c) =>
        c.name === tool.name &&
        isDeepStrictEqual(c.arguments, params.arguments ?? {}),
    );
    check(index >= 0, "OpenCode 工具调用与模型请求不匹配");
    const [call] = this.pending.splice(index, 1);
    const start = Date.now();
    this.options.emit("tool", { name: call.name });
    let isError = false;
    let content: ToolResultMessage["content"];
    try {
      const args = validateToolArguments(tool, call);
      content = (await tool.execute(call.id, args, this.signal)).content;
    } catch (error) {
      isError = true;
      content = [
        { type: "text", text: String(error?.message || error).slice(0, 30000) },
      ];
    }
    this.options.record({
      role: "toolResult",
      toolCallId: call.id,
      toolName: call.name,
      isError,
      content,
      timestamp: Date.now(),
      durationMs: Date.now() - start,
    });
    return { content, isError };
  }
  private async complete(
    payload: Record<string, unknown>,
    res: ServerResponse,
  ) {
    const o = this.options;
    check(
      payload.model === "selected" &&
        payload.stream === true &&
        Array.isArray(payload.messages),
      "OpenCode 模型协议不兼容",
    );
    await this.calls;
    this.signal.throwIfAborted();
    check(this.pending.length === 0, "OpenCode 未执行完上一轮工具");
    const declared = new Set(
      (Array.isArray(payload.tools) ? payload.tools : []).flatMap((t) =>
        object(t) && object(t.function) && typeof t.function.name === "string"
          ? [t.function.name]
          : [],
      ),
    );
    const tools = o.tools.filter((t) =>
      declared.has(this.wireNames.get(t.name)),
    );
    check(
      tools.length === o.tools.length,
      "OpenCode 未成功装入本轮所有工具，请检查 CLI 版本和 MCP 连接",
    );
    o.step();
    for (const message of this.steering.splice(0)) o.record(message);
    // The workbench transcript keeps provider-native reasoning, image data and
    // call IDs intact. OpenCode controls the next step and dispatches MCP.
    const context = normalizeContext({
      systemPrompt: o.system,
      messages: o.history,
      tools,
    });
    const started = performance.now();
    const stream = streamModel(o.model, context, o.thinking, this.signal);
    const id = "chatcmpl-" + uuid();
    const created = Math.floor(Date.now() / 1000);
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
    });
    function chunk(
      delta: object,
      finish_reason: string | null = null,
      usage?: object,
    ) {
      res.write(
        "data: " +
          JSON.stringify({
            id,
            created,
            object: "chat.completion.chunk",
            model: "selected",
            choices: [{ index: 0, delta, finish_reason }],
            usage,
          }) +
          "\n\n",
      );
    }
    chunk({ role: "assistant" });
    for await (const event of stream) {
      this.signal.throwIfAborted();
      if (event.type === "error")
        throw Error(event.error.errorMessage || "模型调用失败");
      if (event.type === "thinking_delta") o.delta("thinking", event.delta);
      if (event.type === "text_delta") {
        o.delta("text", event.delta);
        chunk({ content: event.delta });
      }
      if (event.type !== "done") continue;
      const message = event.message;
      o.record({
        ...message,
        durationMs: Math.round(performance.now() - started),
      });
      this.pending = message.content.filter((p) => p.type === "toolCall");
      if (this.pending.length) {
        const tool_calls = this.pending.map((call, index) => {
          const name = this.wireNames.get(call.name);
          check(name, "模型请求了当前会话不可用的工具 " + call.name);
          return {
            index,
            id: "call_" + uuid().replaceAll("-", ""),
            type: "function",
            function: { name, arguments: JSON.stringify(call.arguments) },
          };
        });
        chunk({ tool_calls });
      } else this.completed = true;
      const u = message.usage;
      chunk(
        {},
        this.pending.length
          ? "tool_calls"
          : event.reason === "length"
            ? "length"
            : "stop",
        {
          prompt_tokens: u.input,
          completion_tokens: u.output,
          total_tokens: u.totalTokens,
        },
      );
      res.end("data: [DONE]\n\n");
      return;
    }
    throw Error("模型连接提前结束");
  }
}
