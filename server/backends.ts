import type { Backend, BackendInfo } from "../shared/types.ts";
import type { BackendAdapter } from "./agent.ts";
import { pi } from "./pi.ts";
import { openCode } from "./opencode.ts";
import { check } from "./store.ts";

const adapters: Record<Backend, BackendAdapter> = { pi, opencode: openCode };
function isBackend(value: unknown): value is Backend {
  return typeof value === "string" && Object.hasOwn(adapters, value);
}

export function backend(value: unknown = "pi"): Backend {
  check(isBackend(value), "未知执行后端");
  const reason = adapters[value].unavailable();
  check(!reason, reason);
  return value;
}
export function listBackends(): BackendInfo[] {
  return Object.keys(adapters)
    .filter(isBackend)
    .map((id) => ({
      id,
      name: adapters[id].name,
      enabled: !adapters[id].unavailable(),
    }));
}
export function resolveBackend(id: Backend | undefined) {
  return adapters[backend(id)];
}
