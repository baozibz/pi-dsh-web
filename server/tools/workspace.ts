import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { Session } from "../../shared/types.ts";
import type { ToolHost } from "../ports.ts";
import { tool, str } from "../tool.ts";
import { check, read, find, change, applyChange, uuid } from "../store.ts";
type FileHost = Pick<ToolHost, "db" | "approvals">;
export function workspaceTools(
  host: FileHost,
  s: Session,
  root: string,
  vision: boolean,
) {
  const db = host.db;
  const items: AgentTool[] = [
    tool(
      "present",
      "Show a workspace deliverable in the web client",
      { path: str },
      ({ path }) => {
        read(root, path, true);
        return path;
      },
    ),
    tool(
      "read",
      "Read a UTF-8 workspace file by relative path. Pass only path to read from the beginning. Optional offset is a 1-based line number. Optional limit is a line count (0 means default).",
      {
        path: str,
        offset: { type: "integer", minimum: 0 },
        limit: { type: "integer", minimum: 0 },
      },
      ({ path, offset = 1, limit = 500 }) => {
        const text = read(root, path);
        const lines = text.split("\n");
        const start = Math.max(0, offset - 1);
        check(
          start < lines.length,
          "offset exceeds file length (" +
            lines.length +
            " lines). Retry with only path.",
        );
        return lines
          .slice(start, start + Math.min(1000, limit > 0 ? limit : 500))
          .join("\n");
      },
      ["path"],
    ),
    tool(
      "glob",
      "List files using a glob such as **/*",
      { pattern: str },
      (a) => find(root, a.pattern),
    ),
    tool(
      "grep",
      "Search files for literal text",
      { text: str, pattern: str },
      (a) => find(root, a.pattern, a.text),
      ["text"],
    ),
    tool(
      "working_directory",
      "Show workspace name",
      {},
      () => db.get("spaces", s.space).name,
    ),
    tool(
      "skill",
      "Read a workspace skill by name",
      { name: str },
      (a) =>
        db
          .all("plugins")
          .find((p) => p.enabled && p.type === "skill" && p.name === a.name)
          ?.content || read(root, ".agents/skills/" + a.name + "/SKILL.md"),
    ),
  ];
  if (vision)
    items.push({
      name: "read_image",
      label: "查看图片",
      description: "Read a PNG, JPEG or WebP file",
      parameters: {
        type: "object",
        properties: { path: str },
        required: ["path"],
      },
      execute: async (_, a) => {
        check(
          a &&
            typeof a === "object" &&
            "path" in a &&
            typeof a.path === "string",
          "需要图片路径",
        );
        const ext = a.path.toLowerCase().split(".").pop();
        check(["png", "jpg", "jpeg", "webp"].includes(ext), "图片格式不支持");
        return {
          content: [
            {
              type: "image",
              mimeType: "image/" + (ext === "jpg" ? "jpeg" : ext),
              data: read(root, a.path, true).toString("base64"),
            },
          ],
          details: {},
        };
      },
    });

  return items;
}
export function editTools(host: FileHost, s: Session, root: string) {
  const db = host.db;
  const save = async (path: string, text: string, signal: AbortSignal) => {
    const edit = change(root, path, text);
    if (s.permission === "ask")
      await host.approvals.ask(s, "修改文件", edit.patch, signal);
    signal?.throwIfAborted();
    applyChange(root, edit);
    db.put("changes", { id: uuid(), sid: s.id, time: Date.now(), ...edit });
    return edit.patch;
  };
  return [
    tool(
      "write",
      "Create or overwrite a text file",
      { path: str, content: str },
      (a, signal) => save(a.path, a.content, signal),
    ),
    tool(
      "edit",
      "Replace one unique exact string in a file",
      { path: str, oldText: str, newText: str },
      (a, signal) => {
        const old = read(root, a.path);
        check(
          a.oldText && old.split(a.oldText).length === 2,
          "原文不存在或不唯一",
        );
        return save(
          a.path,
          old.replace(a.oldText, () => a.newText),
          signal,
        );
      },
    ),
  ];
}
