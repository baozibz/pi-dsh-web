import type { BoardItem, Session } from "../shared/types.ts";
import { boardItems, inspectBoard } from "../shared/board.ts";
import { check, required, uuid } from "./store.ts";
import type { BoardHost } from "./ports.ts";

export function teamRoot(engine: Pick<BoardHost, "session">, session: Session) {
  const root = engine.session(session.parent || session.id);
  check(!root.parent && root.space === session.space, "无效的团队关系");
  return root;
}

type Input = Record<string, unknown>;
const statuses = {
  pending: "pending",
  active: "in_progress",
  done: "completed",
  deleted: "deleted",
} as const;
const actions = [
  "claim",
  "release",
  "edit",
  "set_dependencies",
  "complete",
  "reopen",
  "reassign",
  "delete",
] as const;
const text = { type: "string" };
const strings = { type: "array", items: text };
const fields = {
  subject: text,
  description: text,
  blocked_by: strings,
  write_scopes: strings,
};
export const teamTools = [
  {
    name: "team_task_create",
    about:
      "Create a pending team task. Include acceptance criteria in description. blocked_by takes task IDs; write_scopes takes workspace-relative paths (advisory only).",
    fields,
    required: ["subject", "description"],
  },
  {
    name: "team_task_list",
    about:
      "List live team tasks in creation order. Filter by owner name or unowned, not both. Use nextCursor to continue.",
    fields: {
      status: { type: "string", enum: ["pending", "in_progress", "completed"] },
      owner: text,
      unowned: { type: "boolean" },
      ready: { type: "boolean" },
      cursor: { type: "integer", minimum: 0 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: [],
  },
  {
    name: "team_task_get",
    about:
      "Read one task by ID including current revision, readiness and any overlapping scopes.",
    fields: { task_id: text },
    required: ["task_id"],
  },
  {
    name: "team_task_update",
    about:
      "Apply one action at expected_revision. edit changes subject, description or write_scopes. set_dependencies replaces blocked_by. Only lead can reassign by owner name; omit owner to clear.",
    fields: {
      task_id: text,
      expected_revision: { type: "integer", minimum: 1 },
      action: { type: "string", enum: actions },
      ...fields,
      owner: text,
    },
    required: ["task_id", "expected_revision", "action"],
  },
] as const;

export type TeamCommand = (typeof teamTools)[number]["name"];

function list(input: unknown) {
  check(Array.isArray(input) && input.length <= 128, "请提供至多 128 项的列表");
  return input.map((value) => required(value, 512));
}
function scopes(input: unknown) {
  const paths = list(input).map((value) => {
    const path = value
      .replaceAll("\\", "/")
      .replace(/^\.\//, "")
      .replace(/\/+$/, "");
    check(
      !/^[a-z]:/i.test(path) &&
        !path.includes("\0") &&
        path.split("/").every((p) => p && p !== "." && p !== ".."),
      "写入范围须为工作区相对路径，不能包含 ..",
    );
    return path;
  });
  return [...new Set(paths)];
}

// Only the candidate's outgoing edges change. Walk every reachable branch, including diamonds.
function validate(board: BoardItem[], next: BoardItem) {
  const { byId } = inspectBoard(board);
  if (next.status === "deleted") {
    const dependent = board.find(
      (t) => t.status !== "deleted" && t.blockedBy.includes(next.id),
    );
    check(!dependent, "请先解除下游任务的依赖 · " + dependent?.title);
    return;
  }
  check(
    new Set(next.blockedBy).size === next.blockedBy.length,
    "前置任务不能重复",
  );
  const seen = new Set<string>();
  const todo = [...next.blockedBy];
  while (todo.length) {
    const id = todo.pop();
    check(id !== next.id, "不能循环依赖");
    if (seen.has(id)) continue;
    seen.add(id);
    const task = byId.get(id);
    check(task && task.status !== "deleted", "前置任务不存在");
    todo.push(...task.blockedBy);
  }
}

function current(board: BoardItem[], id: unknown) {
  const task = board.find((t) => t.id === id);
  check(task, "任务不存在");
  return task;
}
function forUpdate(board: BoardItem[], id: unknown, revision: unknown) {
  const task = current(board, id);
  check(
    revision === task.revision,
    "任务版本冲突，当前为 v" + task.revision + "，请重新读取后再操作",
  );
  check(task.status !== "deleted", "任务已删除");
  return task;
}

function transition(
  task: BoardItem,
  a: Input,
  caller: Session,
  root: Session,
  resolve: (name: unknown) => string,
  waiting: boolean,
): BoardItem {
  const lead = root.id === caller.id;
  const next = { ...task, revision: task.revision + 1 };
  if (a.action !== "claim")
    check(lead || task.assignee === caller.id, "仅负责人或主会话可修改任务");
  switch (a.action) {
    case "claim":
      check(!task.assignee || task.assignee === caller.id, "任务已有负责人");
      check(
        task.status === "pending" && !waiting,
        "仅能认领未被阻塞的待处理任务",
      );
      return { ...next, status: "active", assignee: caller.id };
    case "release":
      check(task.status === "active", "仅能释放进行中的任务");
      return { ...next, status: "pending", assignee: "" };
    case "reopen":
      check(task.status === "done", "仅能重开已完成任务");
      return { ...next, status: "pending", assignee: "" };
    case "complete":
      check(task.status === "active", "仅能完成进行中的任务");
      return { ...next, status: "done" };
    case "delete":
      return { ...next, status: "deleted" };
    case "reassign":
      check(lead, "仅主会话可改派任务");
      check(task.status !== "done", "请先重开已完成任务");
      if (a.owner === undefined)
        return { ...next, status: "pending", assignee: "" };
      check(!waiting, "被前置任务阻塞");
      return { ...next, status: "active", assignee: resolve(a.owner) };
    case "set_dependencies":
      return { ...next, blockedBy: list(a.blocked_by) };
    case "edit":
      check(
        a.subject !== undefined ||
          a.description !== undefined ||
          a.write_scopes !== undefined,
        "未指定修改项",
      );
      if (a.subject !== undefined) next.title = required(a.subject, 200);
      if (a.description !== undefined)
        next.description = required(a.description, 16384);
      if (a.write_scopes !== undefined)
        next.writeScopes = scopes(a.write_scopes);
      return next;
    default:
      throw Error("不支持的任务操作");
  }
}

// A single synchronous read/validate/store operation in the server process.
// Always read the latest session, even when Pi created this tool several turns ago.
function openBoard(engine: BoardHost, session: Session) {
  const caller = engine.session(session.id);
  const root = teamRoot(engine, caller);
  check(root.team, "请先开启团队协作");
  const board = boardItems(root);
  const members = engine.children.list(root).agents;
  function resolve(name: unknown) {
    const member = members.find((m) => m.name === name || m.id === name);
    check(
      member && !engine.session(member.id).archived,
      "负责人不属于本团队或已归档",
    );
    return member.id;
  }
  function save(next: BoardItem) {
    validate(board, next);
    const index = board.findIndex((t) => t.id === next.id);
    if (index < 0)
      check(
        board.filter((t) => t.status !== "deleted").length < 256,
        "团队最多保留 256 项未删除任务",
      );
    board[index < 0 ? board.length : index] = next;
    engine.update(root.id, { board });
    return next;
  }
  function render(
    inspect: ReturnType<typeof inspectBoard>["inspect"],
    task: BoardItem,
  ) {
    const { ready, conflicts } = inspect(task);
    return {
      id: task.id,
      revision: task.revision,
      subject: task.title,
      description: task.description,
      status: statuses[task.status],
      owner: task.assignee
        ? (members.find((m) => m.id === task.assignee)?.name ?? task.assignee)
        : undefined,
      blockedBy: task.blockedBy,
      writeScopes: task.writeScopes,
      ready,
      writeScopeWarnings: conflicts.map(
        (t) => "write scopes overlap with " + t.id,
      ),
    };
  }
  return { caller, root, board, resolve, save, render };
}

export function teamTask(
  engine: BoardHost,
  session: Session,
  command: TeamCommand,
  a: Input,
) {
  const { caller, root, board, resolve, save, render } = openBoard(
    engine,
    session,
  );
  const { inspect } = inspectBoard(board);
  switch (command) {
    case "team_task_list": {
      const { cursor = 0, limit = 50, unowned, ready, status, owner } = a;
      check(
        typeof cursor === "number" &&
          Number.isSafeInteger(cursor) &&
          cursor >= 0,
        "cursor 必须为非负整数",
      );
      check(
        typeof limit === "number" &&
          Number.isInteger(limit) &&
          limit >= 1 &&
          limit <= 100,
        "limit 范围为 1 至 100",
      );
      check(
        status === undefined ||
          status === "pending" ||
          status === "in_progress" ||
          status === "completed",
        "无效任务状态",
      );
      check(
        (unowned === undefined || typeof unowned === "boolean") &&
          (ready === undefined || typeof ready === "boolean"),
        "请使用布尔值",
      );
      check(
        owner === undefined || unowned === undefined,
        "不能同时筛选负责人和未分配状态",
      );
      const member = owner === undefined ? undefined : resolve(owner);
      const filtered = board.filter(
        (t) =>
          t.status !== "deleted" &&
          (member === undefined || t.assignee === member) &&
          (unowned === undefined || !t.assignee === unowned) &&
          (status === undefined || statuses[t.status] === status) &&
          (ready === undefined || inspect(t).ready === ready),
      );
      const tasks: ReturnType<typeof render>[] = [];
      let size = 0;
      for (const item of filtered.slice(cursor, cursor + limit)) {
        const row = render(inspect, item);
        size += JSON.stringify(row).length + 1;
        if (tasks.length && size > 29000) break;
        tasks.push(row);
      }
      const end = cursor + tasks.length;
      return { tasks, ...(end < filtered.length ? { nextCursor: end } : {}) };
    }
    case "team_task_get":
      return render(inspect, current(board, a.task_id));
    case "team_task_create": {
      const next = save({
        id: uuid(),
        title: required(a.subject, 200),
        description: required(a.description, 16384),
        status: "pending",
        assignee: "",
        revision: 1,
        blockedBy: list(a.blocked_by === undefined ? [] : a.blocked_by),
        writeScopes: scopes(a.write_scopes === undefined ? [] : a.write_scopes),
      });
      return render(inspectBoard(board).inspect, next);
    }
    case "team_task_update": {
      const old = forUpdate(board, a.task_id, a.expected_revision);
      const next = save(
        transition(
          old,
          a,
          caller,
          root,
          resolve,
          inspect(old).waiting.length > 0,
        ),
      );
      return render(inspectBoard(board).inspect, next);
    }
  }
}

// Keep the original board form and Pi aliases for older conversations.
// The editor saves text, scopes and dependencies as one revision.
export function writeItem(engine: BoardHost, session: Session, input: Input) {
  const { caller, root, board, resolve, save } = openBoard(engine, session);
  check(caller.id === root.id, "仅主会话可直接编辑任务板");
  check(
    input && typeof input === "object" && !Array.isArray(input),
    "缺少任务",
  );
  const old = input.id ? forUpdate(board, input.id, input.revision) : undefined;
  const title = required(
    input.title ?? old?.title,
    old?.title.length > 200 ? 256 : 200,
  );
  const status = input.status ?? old?.status ?? "pending";
  check(
    status === "pending" || status === "active" || status === "done",
    "任务状态无效",
  );
  const assignee =
    input.assignee === undefined
      ? (old?.assignee ?? "")
      : input.assignee === ""
        ? ""
        : resolve(input.assignee);
  const blockedBy =
    input.blockedBy !== undefined
      ? list(input.blockedBy)
      : input.dependency === undefined
        ? (old?.blockedBy ?? [])
        : input.dependency === ""
          ? []
          : [required(input.dependency, 512)];
  if (status !== old?.status && status !== "pending")
    check(
      blockedBy.every((id) => current(board, id).status === "done"),
      "被前置任务阻塞",
    );
  return save({
    id: old?.id ?? uuid(),
    title,
    status,
    assignee,
    blockedBy,
    revision: (old?.revision ?? 0) + 1,
    description:
      input.description === undefined
        ? (old?.description ?? title)
        : required(input.description, 16384),
    writeScopes:
      input.writeScopes === undefined
        ? (old?.writeScopes ?? [])
        : scopes(input.writeScopes),
  });
}
export function legacyTasks(engine: BoardHost, session: Session) {
  return openBoard(engine, session)
    .board.filter((t) => t.status !== "deleted")
    .map((t) => ({ ...t, dependency: t.blockedBy[0] ?? "" }));
}
