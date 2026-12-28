import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { Session } from "../../shared/types.ts";
import type { ToolHost } from "../ports.ts";
import { tool, str, flag } from "../tool.ts";
import {
  teamRoot,
  teamTools,
  legacyTasks,
  teamTask,
  writeItem,
} from "../team.ts";
export function collaborationTools(
  host: Pick<ToolHost, "session" | "update" | "children" | "db" | "workflow">,
  s: Session,
  readOnly: boolean,
) {
  const db = host.db,
    items: AgentTool[] = [];
  if (teamRoot(host, s).team) {
    items.push(
      ...teamTools.map((spec) =>
        tool(
          spec.name,
          spec.about,
          spec.fields,
          (a) => teamTask(host, s, spec.name, a),
          [...spec.required],
        ),
      ),
      tool("team_tasks", "Legacy board view. Prefer team_task_list.", {}, () =>
        legacyTasks(host, s),
      ),
    );
    if (!s.parent)
      items.push(
        tool(
          "team_assign",
          "Legacy lead-only board editor. Existing tasks require id and revision. Prefer team_task_update.",
          {
            id: str,
            revision: { type: "integer" },
            title: str,
            status: str,
            dependency: str,
            assignee: str,
          },
          (a) => writeItem(host, s, a),
          ["title"],
        ),
      );
  }
  if (!readOnly || (s.parent && s.agentName)) {
    items.push(
      tool(
        "list_agents",
        "List the lead and its direct children, including names and statuses",
        {},
        () => host.children.list(s),
      ),
      tool(
        "send_message",
        s.parent
          ? "Send a finding to the delegating agent named lead"
          : "Steer a running direct child or start a new turn on an idle child. Use agent name from list_agents.",
        { agent: str, id: str, message: str },
        (a) => host.children.send(s, a.agent ?? a.id, a.message),
        ["message"],
      ),
    );
  }
  if (!readOnly)
    items.push(
      ...["subagent", "subagent_fork"].map((name) =>
        tool(
          name,
          "Start a read-only child and return immediately. " +
            (name === "subagent_fork" ? "Inherit conversation history. " : "") +
            "Continue useful work. Use wait_agent for pending results, or end the turn to receive a completion notice.",
          {
            prompt: str,
            description: str,
            name: str,
            ...(name === "subagent" ? { fork: flag, model: str } : {}),
          },
          (a) =>
            host.children.start(
              s,
              {
                prompt: a.prompt,
                name: a.name,
                description: a.description,
                model: a.model,
              },
              name === "subagent_fork" || !!a.fork,
            ),
          ["prompt"],
        ),
      ),
      tool(
        "wait_agent",
        "Wait for child reports, a job notification or user steering. Check messages for child results, more for unread reports, jobsPending for job completions. Timeout defaults to 30000 milliseconds.",
        { timeout_ms: { type: "integer", minimum: 10000, maximum: 3600000 } },
        (a, signal) => host.children.wait(s.id, a.timeout_ms, signal),
        [],
      ),
      tool(
        "workflow",
        "Run up to six sequential read-only agents, passing previous results to each step",
        { steps: { type: "array", items: str, minItems: 1, maxItems: 6 } },
        (a, signal) => host.workflow(s, a.steps, signal),
      ),
      tool("list_subagent_models", "List available models", {}, () =>
        db.all("models").map((m) => m.id),
      ),
    );
  return items;
}
