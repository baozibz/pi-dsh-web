import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { Message, UserMessage, ImageContent } from "@earendil-works/pi-ai";
import type { ModelConfig, Thinking } from "../shared/types.ts";

export interface SessionAgent {
  prompt(text: string, images?: ImageContent[]): Promise<void>;
  abort(): void;
  // When consumed, pass the original queued object to AgentInput.record.
  steer(message: UserMessage): void;
  followUp(message: UserMessage): void;
}
export interface AgentInput {
  model: ModelConfig;
  thinking: Thinking;
  system: string;
  history: Message[];
  tools: AgentTool[];
  // Count one model step. False means no more steps after this one.
  step(): boolean;
  tool(name: string): void;
  record(message: Message & { durationMs?: number }): void;
  delta(key: "text" | "thinking", chunk: string): void;
}
export interface BackendAdapter {
  name: string;
  unavailable(): string | undefined;
  create(input: AgentInput): SessionAgent;
}
