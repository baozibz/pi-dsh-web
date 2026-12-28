import type { WorkbenchEvents } from "../shared/events.ts";
import type { State, History, JobUpdate } from "../shared/types.ts";

export function createApi(onUnauthorized: () => void) {
  function api(op: "state"): Promise<State>;
  function api(op: "history", args: { id: string }): Promise<History>;
  function api(
    op: "jobUpdates",
    args: { space: string; sid: string; cursors: Record<string, number> },
  ): Promise<JobUpdate[]>;
  function api(op: string, args?: object): ReturnType<Response["json"]>;
  async function api(op: string, args = {}) {
    const res = await fetch("/api/" + op, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    const data = await res.json();
    if (res.status === 401) onUnauthorized();
    if (!res.ok) throw Error(data.error);
    return data;
  }

  return api;
}
export type Api = ReturnType<typeof createApi>;

type ChatEvents = "tool" | "delta" | "message" | "queued" | "finished";
type Handlers = {
  [K in ChatEvents | "jobs"]: (
    data: WorkbenchEvents[K],
  ) => void | Promise<void>;
} & {
  refresh(): Promise<void>;
  loadHistory(): Promise<void>;
  session(): string;
  connection(message: string): void;
  partial(): void;
  error(message: string): void;
};

// All callbacks, timers and scheduled renders belong to this connection only.
export function subscribe(view: Handlers) {
  const source = new EventSource("/api/events");
  let closed = false;
  let timer: ReturnType<typeof setTimeout>,
    frame = 0;
  function report(error: unknown) {
    if (!closed)
      view.error(error instanceof Error ? error.message : String(error));
  }
  const sync = () => {
    clearTimeout(timer);
    timer = setTimeout(() => view.refresh().catch(report), 65);
  };
  const handlers: {
    [K in keyof WorkbenchEvents]: (
      data: WorkbenchEvents[K],
    ) => void | Promise<void>;
  } = {
    sessions: sync,
    approval: sync,
    tasks: sync,
    refresh: sync,
    jobs: view.jobs,
    warning: ({ message }) => view.error(message),
    tool: (data) => {
      if (data.sid === view.session()) return view.tool(data);
    },
    message: (data) => {
      if (data.sid === view.session()) return view.message(data);
    },
    queued: (data) => {
      if (data.sid === view.session()) return view.queued(data);
    },
    finished: (data) => {
      if (data.sid === view.session()) return view.finished(data);
    },
    delta: (data) => {
      if (data.sid !== view.session()) return;
      view.delta(data);
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (!closed) view.partial();
        });
    },
  };
  for (const [name, handle] of Object.entries(handlers)) {
    source.addEventListener(name, async (event) => {
      if (closed || !(event instanceof MessageEvent)) return;
      try {
        await handle(JSON.parse(event.data));
      } catch (error) {
        report(error);
      }
    });
  }
  source.onerror = () => view.connection("正在重连");
  source.onopen = async () => {
    view.connection("");
    try {
      await view.refresh();
      if (!closed) await view.loadHistory();
    } catch (error) {
      report(error);
    }
  };
  return () => {
    closed = true;
    clearTimeout(timer);
    if (frame) cancelAnimationFrame(frame);
    source.close();
  };
}
