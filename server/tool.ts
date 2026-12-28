import type { AgentTool } from "@earendil-works/pi-agent-core";
export const str = { type: "string" } as const;
export const flag = { type: "boolean" } as const;
export function tool(
  name: string,
  description: string,
  properties: Record<string, object>,
  fn: (params: Record<string, any>, signal: AbortSignal) => unknown,
  mandatory = Object.keys(properties),
): AgentTool {
  return {
    name,
    label: name,
    description,
    parameters: {
      type: "object",
      properties,
      required: mandatory,
      additionalProperties: false,
    },
    execute: async (_, args, signal) => {
      signal?.throwIfAborted();
      const data = await fn(args as Record<string, unknown>, signal);
      return {
        content: [
          {
            type: "text",
            text: (typeof data === "string"
              ? data
              : JSON.stringify(data ?? "OK")
            ).slice(0, 30000),
          },
        ],
        details: {},
      };
    },
  };
}
