import type { BoardItem, Session } from "../shared/types.ts";
import { check, required, uuid } from "./store.ts";
import type { Engine } from "./engine.ts";

export function teamRoot(engine: Engine, session: Session) {
  return session.parent ? engine.session(session.parent) : session;
}
export function writeItem(
  engine: Engine,
  session: Session,
  input: Partial<BoardItem>,
) {
  const root = teamRoot(engine, session);
  check(root.team, "请先开启团队协作");
  const board = root.board || [];
  const old = board.find((t) => t.id === input.id);
  check(!input.id || old, "任务不存在");
  const id = old?.id ?? uuid();
  const title = required(input.title ?? old?.title, 256);
  const assignee = input.assignee ?? old?.assignee ?? "";
  if (assignee && assignee !== root.id)
    check(engine.session(assignee).parent === root.id, "负责人不属于本团队");
  const dependency = input.dependency ?? old?.dependency ?? "";
  const status = input.status ?? old?.status ?? "pending";
  check(["pending", "active", "done"].includes(status), "任务状态无效");
  let cursor = dependency;
  while (cursor) {
    check(cursor !== id, "不能循环依赖");
    const item = board.find((t) => t.id === cursor);
    check(item, "前置任务不存在");
    if (status !== "pending") check(item.status === "done", "被前置任务阻塞");
    cursor = item.dependency;
  }
  if (status !== "done")
    check(
      !board.some((t) => t.dependency === id && t.status !== "pending"),
      "请先重置下游任务",
    );
  const next = { id, title, assignee, dependency, status };
  engine.update(root.id, {
    board: old ? board.map((t) => (t.id === id ? next : t)) : [...board, next],
  });
  return next;
}
