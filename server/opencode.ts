import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtempSync, rmSync, accessSync, constants, statSync } from "node:fs";
import { isAbsolute, join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import type { UserMessage, ImageContent } from "@earendil-works/pi-ai";
import { TurnBridge } from "./opencode-bridge.ts";
import { check, textOf } from "./store.ts";
import type { AgentInput, BackendAdapter } from "./agent.ts";

function binary() {
  const file = process.env.PI_OPENCODE_BIN?.trim();
  if (!file) return;
  const path = resolve(file);
  if (!isAbsolute(file)) return;
  try {
    accessSync(path, constants.X_OK);
    if (statSync(path).isFile()) return path;
  } catch {
    return;
  }
}
export const openCode: BackendAdapter = {
  name: "OpenCode",
  unavailable: () =>
    binary()
      ? undefined
      : "OpenCode 未配置，请在服务端设置 PI_OPENCODE_BIN 为可执行文件的绝对路径",
  create(input) {
    return new OpenCodeAgent({
      ...input,
      record(message) {
        input.history.push(message);
        input.record(message);
      },
    });
  },
};
function environment(
  root: string,
  url: string,
  token: string,
  context: number,
) {
  const env: NodeJS.ProcessEnv = {};
  for (const key of [
    "PATH",
    "SystemRoot",
    "COMSPEC",
    "PATHEXT",
    "LANG",
    "LC_ALL",
    "WINDIR",
  ])
    if (process.env[key]) env[key] = process.env[key];
  return {
    ...env,
    HOME: root,
    USERPROFILE: root,
    TMP: root,
    TEMP: root,
    TMPDIR: root,
    APPDATA: root,
    LOCALAPPDATA: root,
    XDG_CONFIG_HOME: join(root, "config"),
    XDG_DATA_HOME: join(root, "data"),
    XDG_CACHE_HOME: join(root, "cache"),
    XDG_STATE_HOME: join(root, "state"),
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    OPENCODE_DISABLE_MODELS_FETCH: "1",
    OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
    OPENCODE_DISABLE_PROJECT_CONFIG: "1",
    OPENCODE_CONFIG_CONTENT: JSON.stringify({
      model: "workbench/selected",
      small_model: "workbench/selected",
      enabled_providers: ["workbench"],
      provider: {
        workbench: {
          name: "Workbench",
          npm: "@ai-sdk/openai-compatible",
          options: { baseURL: url + "/v1", apiKey: token },
          models: {
            selected: {
              name: "Selected",
              limit: {
                context,
                output: Math.min(8192, Math.floor(context / 2)),
              },
            },
          },
        },
      },
      agent: {
        title: { disable: true },
        summary: { disable: true },
        build: { steps: 1000 },
      },
      permission: { "*": "deny", "pi_*": "allow" },
      share: "disabled",
      snapshot: false,
      compaction: { auto: false, prune: false },
    }),
  };
}
async function runACP(
  options: AgentInput,
  steering: UserMessage[],
  message: string,
  outer: AbortSignal,
) {
  const exe = binary();
  check(exe, "找不到 OpenCode 程序，请检查 PI_OPENCODE_BIN");
  outer.throwIfAborted();
  const ctrl = new AbortController();
  const signal = AbortSignal.any([ctrl.signal, outer]);
  const fail = (error: Error) => {
    if (!signal.aborted) ctrl.abort(error);
  };
  const bridge = new TurnBridge(options, signal, steering, fail);
  const parent = resolve(tmpdir());
  const cwd = mkdtempSync(join(parent, "pi-oc-"));
  try {
    const url = await bridge.listen();
    signal.throwIfAborted();
    const proc = spawn(exe, ["acp", "--pure"], {
      cwd,
      env: environment(cwd, url, bridge.token, options.model.context),
      windowsHide: true,
    });
    const closed = once(proc, "close").catch(() => {});
    const lines = createInterface({ input: proc.stdout, crlfDelay: Infinity });
    // Avoid forwarding raw logs, which can contain tokens or model context.
    proc.stderr.resume();
    proc.on("error", (e) => fail(Error("无法启动 OpenCode · " + e.message)));
    proc.stdin.on("error", () => fail(Error("OpenCode 输入已断开")));
    proc.once("exit", (code) =>
      fail(Error("OpenCode 提前退出，退出码 " + code)),
    );
    let sessionId = "";
    const send = (packet: object) => {
      if (proc.stdin.writable)
        proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...packet }) + "\n");
    };
    const done = Promise.withResolvers<void>();
    const abort = () => {
      if (sessionId) send({ method: "session/cancel", params: { sessionId } });
      done.reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    const startup = setTimeout(
      () => fail(Error("OpenCode 启动超时，请检查 CLI 或本机防火墙")),
      45000,
    );
    const deadline = setTimeout(
      () => fail(Error("OpenCode 本轮执行超过 30 分钟")),
      1800000,
    );
    let phase = 1;
    lines.on("line", (line) => {
      if (signal.aborted) return;
      try {
        const packet = JSON.parse(line);
        if (packet.method) {
          // No filesystem, terminal or native permission delegation to ACP.
          if (packet.id !== undefined)
            send({
              id: packet.id,
              error: {
                code: -32601,
                message: "Only workbench tools are enabled",
              },
            });
          return;
        }
        check(
          packet.id === phase && packet.result && !packet.error,
          "OpenCode ACP 请求失败，阶段 " +
            phase +
            "。请检查 CLI 版本及插件配置",
        );
        const result = packet.result;
        if (phase === 1) {
          check(
            result.protocolVersion === 1 &&
              result.agentCapabilities?.mcpCapabilities?.http,
            "OpenCode 未提供 ACP v1 与 HTTP MCP",
          );
          send({
            id: ++phase,
            method: "session/new",
            params: {
              cwd,
              mcpServers: options.tools.length
                ? [
                    {
                      type: "http",
                      name: "pi",
                      url: url + "/mcp",
                      headers: [
                        {
                          name: "Authorization",
                          value: "Bearer " + bridge.token,
                        },
                      ],
                    },
                  ]
                : [],
            },
          });
        } else if (phase === 2) {
          check(
            typeof result.sessionId === "string" && result.sessionId,
            "OpenCode 创建会话失败",
          );
          sessionId = result.sessionId;
          clearTimeout(startup);
          send({
            id: ++phase,
            method: "session/prompt",
            params: {
              sessionId,
              prompt: [{ type: "text", text: "Workbench request\n" + message }],
            },
          });
        } else {
          check(
            bridge.completed && result.stopReason !== "cancelled",
            "OpenCode 未完成本轮调用 · " + String(result.stopReason),
          );
          done.resolve();
        }
      } catch (error) {
        fail(error instanceof Error ? error : Error("OpenCode 协议错误"));
      }
    });
    try {
      send({
        id: phase,
        method: "initialize",
        params: { protocolVersion: 1, clientCapabilities: {} },
      });
      await done.promise;
    } finally {
      clearTimeout(startup);
      clearTimeout(deadline);
      signal.removeEventListener("abort", abort);
      ctrl.abort();
      proc.stdin.end();
      await Promise.race([closed, delay(600, undefined, { ref: false })]);
      if (proc.exitCode === null && proc.signalCode === null) proc.kill();
      await closed;
      lines.close();
    }
  } finally {
    ctrl.abort();
    await bridge.close();
    if (dirname(cwd) === parent)
      rmSync(cwd, {
        recursive: true,
        force: true,
        maxRetries: 3,
        retryDelay: 100,
      });
  }
}
class OpenCodeAgent {
  private controller = new AbortController();
  private options: AgentInput;
  private next: UserMessage[] = [];
  private steering: UserMessage[] = [];
  constructor(options: AgentInput) {
    this.options = options;
  }
  abort() {
    this.controller.abort();
  }
  steer(message: UserMessage) {
    this.steering.push(message);
  }
  followUp(message: UserMessage) {
    this.next.push(message);
  }
  async prompt(text: string, images: ImageContent[] = []) {
    let input: UserMessage = {
      role: "user",
      content: images.length ? [{ type: "text", text }, ...images] : text,
      timestamp: Date.now(),
    };
    while (input) {
      this.controller.signal.throwIfAborted();
      this.options.record(input);
      await runACP(
        this.options,
        this.steering,
        textOf(input),
        this.controller.signal,
      );
      input = this.steering.shift() ?? this.next.shift();
    }
  }
}
