import type { AgentOptions, AgentTool } from "@earendil-works/pi-agent-core";
import type { Message, Model } from "@earendil-works/pi-ai";
import type { ModelConfig, Thinking } from "../shared/types.ts";
import type { Store } from "./store.ts";
import { Agent } from "@earendil-works/pi-agent-core";
import { streamSimple } from "@earendil-works/pi-ai/api/openai-completions";
import { streamSimple as codexStream } from "@earendil-works/pi-ai/api/openai-codex-responses";
import { codexModel, codexLogin } from "./codex.ts";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";
import { check, required, textOf } from "./store.ts";

const deepseek = await deepseekProvider().getModels();
const defaults = process.env.PI_MODELS || "qwen2.5:7b";
export function seedModels(store: Store) {
  if (store.all("models").length) return;
  for (const id of defaults.split(","))
    store.put("models", {
      id: id.trim(),
      endpoint: process.env.PI_BASE_URL || "http://127.0.0.1:11434/v1",
      source: "env",
      context: 32768,
      vision: /vl|3\.5/.test(id),
    });
  if (process.env.DEEPSEEK_API_KEY)
    for (const m of deepseek)
      store.put("models", {
        id: m.id,
        source: "deepseek",
        endpoint: m.baseUrl,
        context: m.contextWindow,
        vision: m.input.includes("image"),
        reasoning: true,
      });
}
export function validateModel(
  input: ModelConfig,
  old?: ModelConfig,
): ModelConfig {
  check(
    old?.source !== "codex",
    "Codex 使用本机登录，不能在网页中更改地址或密钥",
  );
  const id = required(input.id, 180),
    url = new URL(input.endpoint);
  check(
    !url.search &&
      !url.hash &&
      !url.username &&
      !url.password &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          [
            "127.0.0.1",
            "localhost",
            "[::1]",
            "host.docker.internal",
            "ollama",
          ].includes(url.hostname))),
    "仅支持 HTTPS 或本机 Ollama 地址",
  );
  const context = Number(input.context) || 32768;
  check(
    Number.isSafeInteger(context) && context >= 2048 && context <= 4000000,
    "上下文大小无效",
  );
  const endpoint = url.href.replace(/\/$/, "");
  return {
    id,
    endpoint,
    context,
    vision: !!input.vision,
    reasoning: !!input.reasoning,
    ...(old?.endpoint === endpoint ? { source: old.source, key: old.key } : {}),
    ...(input.key ? { key: required(input.key, 2048), source: "local" } : {}),
  };
}
export function createAgent(
  config: ModelConfig,
  options: {
    system: string;
    history?: Message[];
    tools?: AgentTool[];
    thinking?: Thinking;
    finishTurn?: AgentOptions["finishTurn"];
  },
) {
  if (config.source === "codex") {
    const model = codexModel(config);
    return new Agent({
      streamFn: (_, context, params) =>
        codexStream(model, context, { ...params, transport: "sse" }),
      getApiKey: codexLogin,
      toolExecution: "sequential",
      initialState: {
        model,
        systemPrompt: options.system,
        thinkingLevel: options.thinking || "off",
        messages: options.history || [],
        tools: options.tools || [],
      },
      finishTurn: options.finishTurn,
    });
  }
  const { model, key } = compatible(config);
  return new Agent({
    streamFn: (_, context, params) => streamSimple(model, context, params),
    getApiKey: () => key || "local",
    toolExecution: "sequential",
    onPayload: (payload) => {
      if (config.endpoint.includes(":11434/"))
        (payload as { think: boolean }).think =
          !!config.reasoning && options.thinking !== "off";
      return payload;
    },
    initialState: {
      model,
      systemPrompt: options.system,
      thinkingLevel: config.reasoning ? options.thinking || "off" : "off",
      messages: options.history || [],
      tools: options.tools || [],
    },
    finishTurn: options.finishTurn,
  });
}
export async function complete(
  config: ModelConfig,
  system: string,
  prompt: string,
  signal: AbortSignal,
) {
  const agent = createAgent(config, { system });
  const abort = () => agent.abort();
  signal?.throwIfAborted();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    await agent.prompt(prompt);
    signal?.throwIfAborted();
    const msg = agent.state.messages.at(-1);
    check(
      msg.role === "assistant" && textOf(msg) && msg.stopReason !== "error",
      (msg.role === "assistant" && msg.errorMessage) || "未收到模型文本",
    );
    return textOf(msg);
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}
function compatible(config: ModelConfig) {
  const meta =
    config.endpoint === "https://api.deepseek.com" &&
    deepseek.find((m) => m.id === config.id);
  const key =
    config.source === "deepseek"
      ? process.env.DEEPSEEK_API_KEY
      : config.source === "env"
        ? process.env.PI_API_KEY
        : config.key;
  const model: Model<"openai-completions"> = {
    id: config.id,
    name: config.id,
    api: "openai-completions",
    provider: "pi-web",
    baseUrl: config.endpoint,
    reasoning: !!config.reasoning,
    input: config.vision ? ["text", "image"] : ["text"],
    contextWindow: config.context,
    maxTokens: Math.min(8192, Math.floor(config.context / 2)),
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    compat: {
      supportsStore: false,
      supportsStrictMode: false,
      maxTokensField: "max_tokens",
      supportsDeveloperRole: false,
    },
    ...(meta || {}),
  };

  return { model, key };
}

// OpenCode drives the loop. Only the host's provider adapter sees model credentials.
export function streamModel(
  config: ModelConfig,
  context: import("@earendil-works/pi-ai").TranscriptContext,
  thinking: Thinking,
  signal: AbortSignal,
) {
  const reasoning =
    config.reasoning && thinking !== "off" ? thinking : undefined;
  if (config.source === "codex")
    return codexStream(codexModel(config), context, {
      apiKey: codexLogin(),
      signal,
      transport: "sse",
      reasoning,
    });
  const { model, key } = compatible(config);
  return streamSimple(model, context, {
    signal,
    apiKey: key || "local",
    reasoning,
    onPayload(payload) {
      if (
        config.endpoint.includes(":11434/") &&
        payload &&
        typeof payload === "object"
      )
        Object.assign(payload, { think: !!reasoning });
      return payload;
    },
  });
}
