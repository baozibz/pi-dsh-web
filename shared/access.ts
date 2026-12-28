import type { Session } from "./types.ts";
export function isReadOnly(s: Partial<Session>) {
  return s.mode === "plan" || s.permission === "read" || !!s.parent;
}
