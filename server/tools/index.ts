import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { Session } from "../../shared/types.ts";
import type { ToolHost } from "../ports.ts";
import { tool, str, flag } from "../tool.ts";
import { workspaceTools, editTools } from "./workspace.ts";
import { collaborationTools } from "./collaboration.ts";
import { pluginTools } from "./plugins.ts";
import { isReadOnly } from "../../shared/access.ts";
function sessionTools(
  host: Pick<ToolHost, "session" | "update" | "approvals">,
  s: Session,
) {
  return [
    tool(
      "todo_write",
      "Set checklist for current session",
      {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: { text: str, done: flag },
            required: ["text", "done"],
          },
        },
      },
      (a) => host.update(s.id, { todos: a.items }).todos,
    ),
    tool(
      "ask_user_question",
      "Ask for a missing preference",
      { question: str },
      (a, signal) => host.approvals.ask(s, "提问", a.question, signal),
    ),
    tool(
      "get_goal",
      "Get active goal",
      {},
      () => host.session(s.id).goal || "none",
    ),
  ];
}
// Both adapters receive exactly the same per-turn tool list.
export async function buildTools(
  host: ToolHost,
  s: Session,
  root: string,
  vision: boolean,
): Promise<AgentTool[]> {
  const readOnly = isReadOnly(s);
  const plugins = readOnly ? [] : await pluginTools(host, s, root);
  if (s.profile === "chat")
    return plugins.filter(
      (t) => t.name === "web_fetch" || t.name === "web_search",
    );
  const files = workspaceTools(host, s, root, vision);
  const edits = readOnly ? [] : editTools(host, s, root);
  if (s.profile === "minimal")
    return [...files, ...edits, ...plugins].filter((t) =>
      ["read", "read_image", "write", "edit", "bash", "pwsh"].includes(t.name),
    );
  const items = [
    ...files,
    ...sessionTools(host, s),
    ...collaborationTools(host, s, readOnly),
    ...edits,
  ];
  if (!readOnly)
    items.push(
      tool(
        "update_goal",
        "Update or clear the current user goal",
        { goal: str },
        (a) => host.update(s.id, { goal: a.goal }).goal,
      ),
    );
  return [...items, ...plugins];
}
