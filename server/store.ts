import type { Records, Edit } from "../shared/types.ts";
import type { Message } from "@earendil-works/pi-ai";
import { DatabaseSync } from "node:sqlite";
import {
  mkdirSync,
  realpathSync,
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  statSync,
  lstatSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join, relative, isAbsolute, sep, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { createTwoFilesPatch } from "diff";
import { minimatch } from "minimatch";

export const uuid = randomUUID;
export function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw Error(reason);
}
export function required(str: unknown, max = 100000) {
  check(
    typeof str === "string" && str.trim() && str.length <= max,
    "字段为空或超长",
  );
  return str.trim();
}
export const textOf = (msg: {
  content?: string | { type: string; text?: string }[];
}) =>
  typeof msg.content === "string"
    ? msg.content
    : (msg.content || [])
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("\n");
export function inside(root: string, path: string) {
  const rel = relative(root, path);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep);
}
function init(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  return realpathSync(path);
}
export class Store {
  readonly data: string;
  readonly root: string;
  readonly db: DatabaseSync;
  constructor(data: string, root: string) {
    this.root = init(root);
    this.data = init(data);
    check(!inside(this.root, this.data), "数据目录不得在工作区内");
    this.db = new DatabaseSync(join(this.data, "pi.sqlite"));
    this.db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS records(kind TEXT,id TEXT,value TEXT, PRIMARY KEY(kind,id)); CREATE TABLE IF NOT EXISTS messages(seq INTEGER PRIMARY KEY, sid TEXT,value TEXT); CREATE INDEX IF NOT EXISTS history ON messages(sid,seq)",
    );
    if (!this.all("spaces").length)
      this.put("spaces", { id: "default", name: "默认工作区", path: "." });
  }
  all<K extends keyof Records>(kind: K): Records[K][] {
    return this.db
      .prepare("SELECT value FROM records WHERE kind=?")
      .all(kind)
      .map((r) => JSON.parse(r.value as string));
  }
  get<K extends keyof Records>(
    kind: K,
    id: string,
    optional = false,
  ): Records[K] {
    const row = this.db
      .prepare("SELECT value FROM records WHERE kind=? AND id=?")
      .get(kind, id);
    if (row) return JSON.parse(row.value as string);
    check(optional, "记录不存在 " + kind);
  }
  put<K extends keyof Records>(kind: K, obj: Records[K]): Records[K] {
    this.db
      .prepare("INSERT OR REPLACE INTO records VALUES(?,?,?)")
      .run(kind, obj.id, JSON.stringify(obj));
    return obj;
  }
  del(kind: keyof Records, id: string) {
    this.db.prepare("DELETE FROM records WHERE kind=? AND id=?").run(kind, id);
  }
  // Return only metadata and the patch to the browser. Full file contents
  // stay in SQLite until a specific edit is requested for undo.
  changeSummaries(sid: string): Omit<Edit, "before" | "after">[] {
    return this.db
      .prepare(
        "SELECT json_remove(value,'$.before','$.after') AS summary FROM records WHERE kind='changes' AND json_extract(value,'$.sid')=? ORDER BY rowid",
      )
      .all(sid)
      .map((row) => JSON.parse(String(row.summary)));
  }
  clearChanges(sid: string) {
    this.db
      .prepare(
        "DELETE FROM records WHERE kind='changes' AND json_extract(value,'$.sid')=?",
      )
      .run(sid);
  }
  recentPromptIds(id: string): string[] {
    return this.get("promptRequests", id, true)?.recent ?? [];
  }
  append(id: string, m: Message, requestId?: string) {
    const insert = () => {
      this.db
        .prepare("INSERT INTO messages(sid,value) VALUES(?,?)")
        .run(id, JSON.stringify(m));
    };
    if (!requestId) return insert();
    // A cancelled pending message has no transcript entry and remains retryable.
    this.transaction(() => {
      insert();
      const recent = [...this.recentPromptIds(id), requestId].slice(-64);
      this.put("promptRequests", { id, recent });
    });
  }
  history(id: string): Message[] {
    return this.db
      .prepare("SELECT value FROM messages WHERE sid=? ORDER BY seq")
      .all(id)
      .map((r) => JSON.parse(r.value as string));
  }
  replace(id: string, items: Message[]) {
    this.transaction(() => {
      this.db.prepare("DELETE FROM messages WHERE sid=?").run(id);
      for (const m of items) this.append(id, m);
    });
  }
  private transaction(write: () => void) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      write();
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  search(q: string) {
    return this.db
      .prepare(
        "SELECT DISTINCT sid FROM messages WHERE instr(lower(value),lower(?))>0 LIMIT 300",
      )
      .all(q)
      .map((x) => x.sid);
  }
  folder(id: string) {
    return secure(this.root, this.get("spaces", id).path);
  }
}
const denied =
  /^(?:\.git|\.ssh|\.env(?:\..*)?|\.npmrc|\.data|\.aws|\.gnupg|\.credentials.*|.*\.(?:pem|key))$/i;
export function secure(root: string, path = ".") {
  check(
    typeof path === "string" && !isAbsolute(path) && !/[:\x00]/.test(path),
    "请使用工作区相对路径",
  );
  let dest = root;
  for (const part of path.split(/[\\/]+/)) {
    if (!part || part === ".") continue;
    check(
      part !== ".." && !denied.test(part) && !/[. ]$/.test(part),
      "禁止访问此路径",
    );
    dest = join(dest, part);
    let info;
    try {
      info = lstatSync(dest);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    check(
      !info?.isSymbolicLink() &&
        (!info || inside(root, realpathSync(dest))) &&
        (!info?.isFile() || info.nlink === 1),
      "禁止链接",
    );
  }
  check(inside(root, dest), "越出工作区");
  return dest;
}
export function list(root: string, path = ".") {
  const dir = secure(root, path);
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => !denied.test(e.name) && (e.isDirectory() || e.isFile()))
    .map((e) => ({
      name: e.name,
      path: relative(root, join(dir, e.name)).split(sep).join("/"),
      dir: e.isDirectory(),
    }))
    .sort(
      (a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name),
    );
}
export function read(root: string, path: string, binary: true): Buffer;
export function read(root: string, path: string, binary?: false): string;
export function read(
  root: string,
  path: string,
  binary: boolean = false,
): string | Buffer {
  const file = secure(root, path),
    info = statSync(file);
  check(
    info.isFile() && info.size <= (binary ? 6 : 2) * 1024 * 1024,
    "文件过大或非普通文件",
  );
  const buf = readFileSync(file);
  if (binary) return buf;
  check(!buf.includes(0), "非文本文件");
  return buf.toString("utf8");
}
export function find(
  root: string,
  pattern = "**/*",
  needle?: string,
  filename?: string,
) {
  const result = [],
    dirs = ["."];
  let n = 0;
  while (dirs.length && n++ < 1000 && result.length < 150) {
    for (const entry of list(root, dirs.pop())) {
      if (result.length >= 150) break;
      if (entry.dir) {
        if (!["node_modules", "dist", ".cache"].includes(entry.name))
          dirs.push(entry.path);
        continue;
      }
      if (
        filename &&
        !entry.path.toLowerCase().includes(filename.toLowerCase())
      )
        continue;
      if (!minimatch(entry.path, pattern, { matchBase: true, dot: true }))
        continue;
      if (!needle) result.push(entry.path);
      else
        try {
          for (const [i, line] of read(root, entry.path)
            .split("\n")
            .entries()) {
            if (result.length >= 150) break;
            if (line.toLowerCase().includes(needle.toLowerCase()))
              result.push(
                entry.path + ":" + (i + 1) + " " + line.slice(0, 280),
              );
          }
        } catch {}
    }
  }
  return result;
}
export function change(root: string, path: string, after: string) {
  check(required(path, 1024) === path, "文件名不能包含首尾空格");
  const file = secure(root, path),
    before = existsSync(file) ? read(root, path) : null;
  check(
    typeof after === "string" && Buffer.byteLength(after) <= 2097152,
    "无效文本或超过 2 MB",
  );
  return {
    path,
    before,
    after,
    patch:
      createTwoFilesPatch(path, path, before ?? "", after, "", "", {
        timeout: 500,
      }) ?? "大文件未生成差异",
  };
}
export function applyChange(
  root: string,
  { path, before, after }: Pick<Edit, "path" | "before" | "after">,
) {
  const file = secure(root, path);
  check(
    (existsSync(file) ? read(root, path) : null) === before,
    "文件已变更，请刷新后重试",
  );
  if (after === null) return rmSync(file);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + "." + uuid();
  writeFileSync(tmp, after, {
    mode: existsSync(file) ? statSync(file).mode : 0o644,
    flag: "wx",
  });
  renameSync(tmp, file);
}
export function manage(root: string, op: string, path: string, to: string) {
  const file = secure(root, required(path));
  check(file !== root, "不能修改工作区根目录");
  if (op === "mkdir") return mkdirSync(file);
  if (op === "rename") {
    const dest = secure(root, required(to));
    check(!existsSync(dest), "目标已存在");
    return renameSync(file, dest);
  }
  if (op === "delete") {
    check(statSync(file).isFile(), "仅可删除普通文件");
    rmSync(file);
    return;
  }
  throw Error("未知操作");
}
