import type { Message } from "@earendil-works/pi-ai";
import { check, required } from "./store.ts";
type ExportNode = {
  id: number;
  parent_id: number | null;
  role: string;
  inserted_at?: string;
  fragments: { type: string; content?: string }[];
};
type ExportFile = {
  title?: string;
  messages: ExportNode[];
  current_message_id?: number;
};
export function conversation(file: ExportFile, model: string) {
  check(
    Array.isArray(file?.messages) &&
      file.messages.length > 0 &&
      file.messages.length <= 10000,
    "消息数量需为 1 至 10000",
  );
  const byId = new Map<number, ExportNode>();
  for (const m of file.messages) {
    check(
      Number.isSafeInteger(m.id) &&
        !byId.has(m.id) &&
        Array.isArray(m.fragments),
      "导出消息结构无效",
    );
    byId.set(m.id, m);
  }
  let id = file.current_message_id ?? Math.max(...byId.keys());
  const list: Message[] = [];
  const seen = new Set<number>();
  while (id != null) {
    const node = byId.get(id);
    check(node && !seen.has(id), "消息引用缺失或成环");
    seen.add(id);
    const text = node.fragments
      .filter(
        (f) =>
          ["REQUEST", "RESPONSE", "TEMPLATE_RESPONSE"].includes(f.type) &&
          typeof f.content === "string",
      )
      .map((f) => f.content)
      .join("\n");
    const timestamp = Date.parse(node.inserted_at || "") || Date.now();
    if (text && node.role === "USER")
      list.push({ role: "user", timestamp, content: [{ type: "text", text }] });
    if (text && node.role === "ASSISTANT")
      list.push({
        role: "assistant",
        timestamp,
        content: [{ type: "text", text }],
        model,
        provider: "import",
        api: "openai-completions",
        stopReason: "stop",
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
      });
    id = node.parent_id;
  }
  check(list.length, "所选分支没有可导入的文本");
  return {
    title: required((file.title || "导入会话").slice(0, 100)),
    messages: list.reverse(),
  };
}
