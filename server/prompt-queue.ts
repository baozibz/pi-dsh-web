import type { Message, UserMessage } from "@earendil-works/pi-ai";
import type { QueuedPrompt } from "../shared/types.ts";
import type { SessionAgent } from "./agent.ts";
import { check } from "./store.ts";

function preview(text: string) {
  if (text.length <= 240) return text;
  return text.slice(0, 239).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

// Both backends record the exact UserMessage handed to steer/followUp.
// Identity keeps equal text, unkeyed messages and automatic prompts distinct.
export class PromptQueue {
  private readonly pending = new Map<UserMessage, QueuedPrompt>();
  private initial?: string;

  constructor(initial?: string) {
    this.initial = initial;
  }
  get size() {
    return this.pending.size;
  }
  has(requestId: string) {
    return (
      this.initial === requestId ||
      [...this.pending.values()].some((p) => p.requestId === requestId)
    );
  }
  add(agent: SessionAgent, prompt: QueuedPrompt) {
    const size = [...this.pending.values()].reduce(
      (sum, p) => sum + p.text.length,
      prompt.text.length,
    );
    check(this.pending.size < 64 && size <= 256000, "排队消息过多，请稍后再试");
    const message: UserMessage = {
      role: "user",
      content: [{ type: "text", text: prompt.text }],
      timestamp: Date.now(),
    };
    if (prompt.steer) agent.steer(message);
    else agent.followUp(message);
    this.pending.set(message, prompt);
    return preview(prompt.text);
  }
  take(message: Message) {
    if (message.role !== "user") return {};
    const prompt = this.pending.get(message);
    if (prompt) {
      this.pending.delete(message);
      return { queued: true, requestId: prompt.requestId };
    }
    // Only the initial prompt gets this ID. Goal rounds are generated internally.
    const requestId = this.initial;
    this.initial = undefined;
    return { requestId };
  }
  snapshot(): QueuedPrompt[] {
    return [...this.pending.values()]
      .sort((a, b) => Number(b.steer) - Number(a.steer))
      .map((p) => ({ ...p, text: preview(p.text) }));
  }
}
