import type { History, State } from "./types.ts";

// Each SSE event name has exactly one wire payload on both sides.
export interface WorkbenchEvents {
  sessions: { id: string };
  refresh: Record<string, never>;
  tasks: Record<string, never>;
  approval: { sid: string };
  jobs: { space: string; sid: string; counts: State["jobCounts"] };
  warning: { message: string };
  delta: { sid: string; key: "text" | "thinking"; chunk: string };
  message: {
    sid: string;
    message: History["messages"][number];
    queue?: History["queue"];
  };
  tool: { sid: string; name: string };
  queued: { sid: string; text: string; queue: History["queue"] };
  finished: { sid: string };
}
export type Emit = <K extends keyof WorkbenchEvents>(
  name: K,
  data: WorkbenchEvents[K],
) => void;
