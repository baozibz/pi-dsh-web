import type { BoardItem, Session } from "./types.ts";

// Old session snapshots have one dependency and no revision.
export function boardItems(session: Session): BoardItem[] {
  return (session.board ?? []).map((item) => {
    if ("revision" in item) return item;
    const { dependency, ...fields } = item;
    return {
      ...fields,
      description: "",
      revision: 1,
      blockedBy: dependency ? [dependency] : [],
      writeScopes: [],
    };
  });
}

function overlaps(a: string, b: string) {
  return a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
}

export function inspectBoard(board: BoardItem[]) {
  const byId = new Map(board.map((item) => [item.id, item]));
  const writers = board.filter(
    (item) => item.status === "active" && item.writeScopes.length,
  );
  function inspect(item: BoardItem) {
    const waiting = item.blockedBy.filter(
      (id) => byId.get(id)?.status !== "done",
    );
    const ready = item.status === "pending" && waiting.length === 0;
    const conflicts =
      item.status === "done" ||
      item.status === "deleted" ||
      !item.writeScopes.length
        ? []
        : writers.filter(
            (other) =>
              other.id !== item.id &&
              item.writeScopes.some((a) =>
                other.writeScopes.some((b) => overlaps(a, b)),
              ),
          );
    return { ready, waiting, conflicts };
  }
  return { byId, inspect };
}
