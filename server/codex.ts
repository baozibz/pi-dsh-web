import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { openaiCodexProvider } from "@earendil-works/pi-ai/providers/openai-codex";
import type { ModelConfig } from "../shared/types.ts";
import { check, type Store } from "./store.ts";

const models = await openaiCodexProvider().getModels();
const endpoint = "https://chatgpt.com/backend-api";
function official(id: string) {
  const model = models.find((m) => m.id === id);
  check(
    model &&
      model.api === "openai-codex-responses" &&
      model.baseUrl === endpoint,
    "当前 Pi 版本不支持这个 Codex 模型",
  );
  return model;
}

export function configureCodex(store: Store) {
  const id = process.env.PI_CODEX_MODEL?.trim();
  if (!id) return;
  const model = official(id);
  const old = store.get("models", id, true);
  check(!old || old.source === "codex", "已有同名模型，请先重命名自定义模型");
  store.put("models", {
    id,
    source: "codex",
    endpoint,
    context: model.contextWindow,
    vision: model.input.includes("image"),
    reasoning: model.reasoning,
  });
}

export function codexModel(config: ModelConfig) {
  check(
    config.source === "codex" &&
      config.endpoint === endpoint &&
      config.id === process.env.PI_CODEX_MODEL?.trim(),
    "请在服务端设置 PI_CODEX_MODEL 并重启",
  );
  return official(config.id);
}

// Codex owns login and renewal. Never persist its credentials in the app database.
export function codexLogin(): string {
  try {
    const path = join(
      process.env.CODEX_HOME || join(homedir(), ".codex"),
      "auth.json",
    );
    const login = JSON.parse(readFileSync(path, "utf8"));
    if (
      login.auth_mode === "chatgpt" &&
      typeof login.tokens?.access_token === "string" &&
      login.tokens.access_token
    )
      return login.tokens.access_token;
  } catch {}
  throw Error("未找到有效的本机 Codex 登录，请先登录 Codex 后再试");
}
