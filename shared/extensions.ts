import type { Profile } from "./catalog.ts";
import type { Session } from "./types.ts";

export type Config = Record<string, string | number | boolean>;
export interface ExtensionSetting {
  id: string;
  enabled: boolean;
  profiles: Profile[];
  config: Config;
  revision: string;
}
export interface ExtensionSpec {
  id: string;
  name: string;
  version: string;
  description: string;
  source: "builtin" | "bundled" | "local";
  available: Profile[];
  defaults: Config;
}
export interface Shortcut {
  name: string;
  title: string;
  prompt: string;
}
export interface ExtensionInfo extends ExtensionSpec, ExtensionSetting {
  running: boolean;
  changed: boolean;
  tools: string[];
  commands: Shortcut[];
  error?: string;
}
export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<
    string,
    { type: "string" | "boolean" | "number" | "integer"; description?: string }
  >;
}
export interface Invocation {
  session: string;
  workspace: string;
  profile: Profile;
  signal: AbortSignal;
}
export interface ExtensionContext {
  readonly id: string;
  readonly config: Readonly<Config>;
  tool(
    spec: ToolSpec,
    run: (args: Readonly<Config>, context: Invocation) => unknown,
  ): void;
  command(command: Shortcut): void;
  prompt(text: string): void;
  onDispose(fn: () => unknown): void;
}

export function hasExtensionAccess(s: Partial<Session>) {
  return (
    !s.parent &&
    s.mode !== "plan" &&
    s.permission !== "read" &&
    !["chat", "minimal"].includes(s.profile)
  );
}
export function appliesTo(p: ExtensionSetting, profile: Profile = "standard") {
  return p.enabled && p.profiles.includes(profile);
}
