import type { Engine } from "../engine.ts";
import type { Commands, Fields } from "./commands.ts";
import { existsSync, mkdirSync, statSync } from "node:fs";
import {
  applyChange,
  change,
  check,
  find,
  list,
  manage,
  read,
  required,
  secure,
  uuid,
} from "../store.ts";
import { git } from "../process.ts";
export function workspaceCommands(engine: Engine) {
  const { db, emit } = engine;

  const getSession = (id: string) => engine.session(id);

  function job(op: "job" | "jobs" | "jobUpdates" | "kill", a: Fields) {
    const { space, id } = a;

    const sid = a.sid || "";
    if (sid) check(getSession(sid).space === space, "会话不在当前工作区");
    if (op === "kill") return engine.jobs.stop(id, space, sid);
    if (op === "jobs") return engine.jobs.list(space, sid);
    if (op === "jobUpdates") return engine.jobs.updates(space, sid, a.cursors);
    return {
      id: engine.jobs.start(db.folder(a.space), space, a.command, { sid }).info
        .id,
    };
  }
  return {
    skills(a) {
      const dir = ".agents/skills";
      const root = db.folder(a.space);
      if (!existsSync(secure(root, dir))) return [];
      return list(root, dir)
        .filter((x) => x.dir && existsSync(secure(root, x.path + "/SKILL.md")))
        .map((x) => x.name);
    },
    undo(a) {
      const { id } = a;
      const c = db.get("changes", id);
      engine.requireIdle(c.sid);
      check(!c.undone, "已经撤销");
      applyChange(db.folder(getSession(c.sid).space), {
        path: c.path,
        before: c.after,
        after: c.before,
      });
      db.put("changes", { ...c, undone: true });
      return;
    },
    space(a) {
      const { id } = a;
      const dir = secure(db.root, required(a.path, 800));
      if (!existsSync(dir) && a.create) mkdirSync(dir, { recursive: true });
      check(statSync(dir).isDirectory(), "请选择目录");
      const name = required(a.name, 100);
      const result = db.put("spaces", {
        id: id ? db.get("spaces", id).id : uuid(),
        path: id ? db.get("spaces", id).path : a.path,
        name,
      });
      emit("refresh", {});
      return result;
    },
    unspace(a) {
      const { id } = a;
      check(
        id !== "default" &&
          ![...db.all("sessions"), ...db.all("tasks")].some(
            (s) => s.space === id,
          ),
        "请先清理关联会话、任务。默认工作区不可移除",
      );
      engine.jobs.forgetUnbound(id);
      db.del("spaces", id);
      emit("refresh", {});
      return;
    },
    files(a) {
      const { path } = a;
      return list(db.folder(a.space), path);
    },
    find(a) {
      return find(db.folder(a.space), a.pattern || "**/*", a.q, a.filename);
    },
    read(a) {
      const { path } = a;
      return { text: read(db.folder(a.space), path) };
    },
    image(a) {
      const { path } = a;
      return { data: read(db.folder(a.space), path, true).toString("base64") };
    },
    save(a) {
      const { path } = a;
      const c = change(db.folder(a.space), path, a.text);
      check(c.before === a.original, "文件内容已变化，请刷新");
      applyChange(db.folder(a.space), c);
      return;
    },
    file(a) {
      const { path } = a;
      return manage(db.folder(a.space), a.action, path, a.to);
    },
    async git(a) {
      return { output: await git(db.folder(a.space), a.action) };
    },
    jobs(a) {
      return job("jobs", a);
    },
    jobUpdates(a) {
      return job("jobUpdates", a);
    },
    kill(a) {
      return job("kill", a);
    },
    job(a) {
      return job("job", a);
    },
  } satisfies Commands;
}
