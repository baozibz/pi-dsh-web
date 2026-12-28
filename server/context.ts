import { existsSync } from "node:fs";
import type { Message } from "@earendil-works/pi-ai";
import type { Session, Settings } from "../shared/types.ts";
import { read, secure, type Store } from "./store.ts";

// A provider must never see an orphan result or a half-completed call group.
// Match within one assistant turn since providers can reuse IDs across turns.
export function safeHistory(list: Message[]) {
  const output: Message[] = [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (m.role === "toolResult") continue;
    if (m.role !== "assistant") {
      output.push(m);
      continue;
    }
    if (m.stopReason === "error" || m.stopReason === "aborted") continue;
    const pending = new Set(
      m.content.flatMap((c) => (c.type === "toolCall" ? [c.id] : [])),
    );
    const results: Message[] = [];
    while (i + 1 < list.length) {
      const next = list[i + 1];
      if (next.role !== "toolResult") break;
      i++;
      if (pending.delete(next.toolCallId)) results.push(next);
    }
    if (!pending.size) output.push(m, ...results);
  }
  return output;
}

export function prepareContext({
  db,
  session: s,
  root,
  name,
  team,
  extensions,
}: {
  db: Store;
  session: Session;
  root: string;
  name: string;
  team: boolean;
  extensions: string[];
}) {
  const id = s.id;
  const prefs: Partial<Settings> = db.get("settings", "global", true) || {};
  const plugins = db
    .all("plugins")
    .filter((p) => p.enabled && p.type === "prompt")
    .map((p) => p.content);
  const rules =
    !["chat", "minimal"].includes(s.profile) &&
    existsSync(secure(root, "AGENTS.md"))
      ? read(root, "AGENTS.md").slice(0, 10000)
      : "";
  const system = [
    s.profile === "chat"
      ? "You are " +
        name +
        ". Answer in the user's language. No implicit workspace access is available."
      : "You are " +
        name +
        ", a coding assistant. Answer in the user language. Use tools for files. Never claim an action that was not executed. Paths relative to the workspace.",
    s.mode === "plan"
      ? "Read-only planning. Propose steps; do not modify files."
      : "",
    s.parent && s.agentName
      ? "You are " +
        s.agentName +
        ", delegated by lead. Your final reply is sent back to lead."
      : "",
    prefs.system,
    s.preset,
    s.goal && !s.goalPaused
      ? "Goal: " +
        s.goal +
        ". When achieved, call update_goal with an empty string."
      : "",
    team && s.profile !== "minimal" && s.profile !== "chat"
      ? "Your team name is " +
        (s.parent ? s.agentName || s.id : "lead") +
        ". Use team_task_list and team_task_get, then team_task_update with the latest expected_revision to claim ready tasks and complete your work. On conflict read again. Only lead can reassign by agent name. Write scopes warn of overlap and grant no permissions. Board changes never wake agents. Use send_message to start work and wait_agent for delegated results when available."
      : "",
    s.todos.length ? "Checklist: " + JSON.stringify(s.todos) : "",
    ...plugins,
    ...extensions,
    rules,
  ]
    .filter(Boolean)
    .join("\n");
  const history = safeHistory(db.history(id).slice(s.cut || 0));
  if (s.summary)
    history.unshift({
      role: "user",
      content: "前文摘要\n" + s.summary,
      timestamp: Date.now(),
    });

  return { system, history, limit: prefs.steps || 24 };
}
