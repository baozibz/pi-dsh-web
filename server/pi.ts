import type { BackendAdapter } from "./agent.ts";
import { createAgent } from "./models.ts";

export const pi: BackendAdapter = {
  name: "Pi",
  unavailable: () => undefined,
  create({
    model,
    system,
    history,
    tools,
    thinking,
    step,
    delta,
    tool,
    record,
  }) {
    const agent = createAgent(model, {
      system,
      history,
      tools,
      thinking,
      finishTurn: ({ toolResults }) => {
        if (!step()) {
          if (toolResults.length) throw Error("已达到最大步骤数");
          return { action: "end" };
        }
      },
    });
    const starts = new Map<string, number>();
    agent.subscribe((e) => {
      if (e.type === "message_start" && e.message.role === "assistant")
        starts.set("assistant", performance.now());
      if (e.type === "tool_execution_start")
        starts.set("tool:" + e.toolCallId, performance.now());
      if (e.type === "message_update") {
        const a = e.assistantMessageEvent;
        if (a.type === "text_delta" || a.type === "thinking_delta") {
          const key = a.type === "text_delta" ? "text" : "thinking";
          delta(key, a.delta);
        }
      }
      if (e.type === "message_end") {
        const m = e.message;
        const key = m.role === "toolResult" ? "tool:" + m.toolCallId : m.role;
        const start = starts.get(key);
        starts.delete(key);
        record(
          start === undefined
            ? m
            : { ...m, durationMs: Math.round(performance.now() - start) },
        );
      }
      if (e.type === "tool_execution_start") tool(e.toolName);
    });

    return agent;
  },
};
