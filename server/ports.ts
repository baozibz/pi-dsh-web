import type { Session, Prompt, StepResult } from "../shared/types.ts";
import type { Emit } from "../shared/events.ts";
import type { Store } from "./store.ts";
import type { Jobs } from "./jobs.ts";
import type { ChildAgents } from "./agents.ts";
import type { Mcp } from "./process.ts";
import type { Extensions } from "./extensions.ts";
import type { Automation } from "./automation.ts";
import type { Approvals } from "./approvals.ts";

export type RunSource = "interactive" | "wake" | "schedule";

interface Sessions {
  session(id: string): Session;
  update(id: string, attrs: Partial<Session>): Session;
}
interface RunHost extends Pick<Sessions, "session"> {
  readonly db: Store;
  isRunning(id: string): boolean;
  run(id: string, input: Prompt, source?: RunSource): Promise<void>;
}
export interface TaskHost extends RunHost {
  readonly emit: Emit;
  create(input: Partial<Session> & { space: string }): Session;
}
export interface ChildHost extends RunHost, Pick<Sessions, "update"> {
  readonly jobs: Pick<Jobs, "pendingNotice">;
  notifyOwner(id: string): void;
  childSession(
    parent: Session,
    prompt: string,
    fork?: boolean,
    model?: string,
  ): Session;
}
export interface BoardHost extends Sessions {
  readonly children: Pick<ChildAgents, "list">;
}
export interface BuiltinHost {
  readonly db: Store;
  readonly emit: Emit;
  readonly jobs: Pick<Jobs, "execute" | "read" | "stop" | "roster">;
  readonly mcp: Pick<Mcp, "connect">;
  readonly automation: Pick<Automation, "save" | "remove">;
  readonly approvals: Pick<Approvals, "ask">;
  readonly extensions: Pick<Extensions, "allowed">;
}
export interface ToolHost extends Sessions, BuiltinHost {
  readonly extensions: Pick<
    Extensions,
    "allowed" | "tools" | "list" | "change"
  >;
  readonly children: Pick<ChildAgents, "list" | "send" | "start" | "wait">;
  workflow(
    s: Session,
    steps: string[],
    signal: AbortSignal,
  ): Promise<StepResult[]>;
}
