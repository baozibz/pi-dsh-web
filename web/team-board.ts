import { boardItems, inspectBoard } from "../shared/board.ts";
import type { Session, BoardItem } from "../shared/types.ts";
import {
  $,
  modal,
  html,
  btn,
  esc,
  draw,
  row,
  dialog,
  field,
  select,
} from "./ui.ts";
import type { Api } from "./transport.ts";
export function createBoard({
  api,
  refresh,
  sessions,
  current,
}: {
  api: Api;
  refresh: () => Promise<void>;
  sessions: () => Session[];
  current: () => Session | undefined;
}) {
  function teamLabels(t: BoardItem, root: Session, ready: boolean) {
    const member = sessions().find((member) => member.id === t.assignee);
    const owner =
      t.assignee === root.id
        ? "主会话"
        : member?.agentName ||
          member?.title ||
          (t.assignee ? "已移除的成员" : "未分配");
    const status =
      t.status === "done"
        ? "已完成"
        : t.status === "active"
          ? "进行中"
          : ready
            ? "可认领"
            : "被阻塞";
    return { owner, status };
  }
  let boardFilter = "all";
  let boardMarkup = "";
  function renderBoard() {
    const list = $("#teamRows");
    if (!list || !modal.open) return;
    const root = current();
    if (!root?.team || root.id !== list.dataset.root) {
      modal.close();
      return;
    }
    const board = boardItems(root).filter((t) => t.status !== "deleted");
    const { byId: tasks, inspect } = inspectBoard(board);
    const name = (id: string) => tasks.get(id)?.title ?? id;
    const rows = board.map((t) => ({ t, ...inspect(t) }));
    const choices = [
      ["all", "全部", rows],
      ["ready", "可认领", rows.filter((r) => r.ready)],
      [
        "waiting",
        "被阻塞",
        rows.filter((r) => r.waiting.length && r.t.status === "pending"),
      ],
      ["active", "进行中", rows.filter((r) => r.t.status === "active")],
      ["done", "已完成", rows.filter((r) => r.t.status === "done")],
    ] as const;
    const filters = row(
      ...choices.map(([id, label, matches]) =>
        btn(
          "teamFilter",
          label + " " + matches.length,
          "",
          id,
          boardFilter === id ? "selected" : "",
        ),
      ),
    );
    const cards = (choices.find(([k]) => k === boardFilter)?.[2] ?? rows)
      .map(({ t, ready, waiting, conflicts }) => {
        const key = t.id + "/" + t.revision;
        const { owner, status } = teamLabels(t, root, ready);
        const buttons = [];
        if (ready && (!t.assignee || t.assignee === root.id))
          buttons.push(btn("board-claim", "认领", "", key, "outline"));
        if (t.status === "active")
          buttons.push(
            btn("board-complete", "完成", "check", key, "outline"),
            btn("board-release", "释放", "", key),
          );
        if (t.status === "done")
          buttons.push(btn("board-reopen", "重开", "", key));
        else if (!waiting.length || t.assignee)
          buttons.push(
            btn("board-reassign", t.assignee ? "改派" : "指派", "", key),
          );
        buttons.push(
          btn("boardItem", "编辑", "", key),
          btn("board-delete", "", "trash-2", key, "", "删除任务"),
        );
        return (
          '<article class="teamCard" data-task="' +
          esc(t.id) +
          '"><div class="row wrap"><span class="taskBadge ' +
          (ready ? "ready" : t.status) +
          '">' +
          status +
          '</span><strong class="grow">' +
          esc(t.title) +
          "</strong><small>v" +
          t.revision +
          "</small></div>" +
          "<p>" +
          esc(owner) +
          (t.writeScopes.length ? " · " + esc(t.writeScopes.join("、")) : "") +
          "</p>" +
          (t.description && t.description !== t.title
            ? '<p class="teamDetail">' + esc(t.description) + "</p>"
            : "") +
          (t.blockedBy.length
            ? "<p>前置已完成 " +
              (t.blockedBy.length - waiting.length) +
              " / " +
              t.blockedBy.length +
              (waiting.length
                ? " · 等待 " + esc(waiting.map(name).join("、"))
                : "") +
              "</p>"
            : "") +
          (conflicts.length
            ? '<p class="danger">与「' +
              esc(conflicts.map((c) => c.title).join("」「")) +
              "」的写入范围重叠</p>"
            : "") +
          row(...buttons) +
          "</article>"
        );
      })
      .join("");
    const output =
      filters +
      (cards ||
        '<p class="teamHint">' +
          (board.length
            ? "此筛选下没有任务。"
            : "添加任务，勾选需要先完成的工作，再由主会话或成员认领。") +
          "</p>");
    if (output !== boardMarkup) {
      boardMarkup = output;
      html(list, output);
      draw();
    }
  }

  function showBoard(filter = boardFilter) {
    boardFilter = filter;
    boardMarkup = "";
    dialog(
      "共享任务板",
      row(
        btn("boardItem", "添加任务", "plus", "", "primary"),
        btn("child", "新增成员", "user-plus"),
        btn("toggleTeam", "关闭团队协作"),
      ) +
        '<p class="teamHint">指派后需另行通知成员。写入范围用于提示冲突。</p><div id="teamRows" data-root="' +
        esc(current()?.id) +
        '"></div>',
    );
    renderBoard();
  }

  async function boardAction(act: string, key: string) {
    const root = current();
    if (!root?.team) throw Error("请先开启团队协作");
    const board = boardItems(root).filter((t) => t.status !== "deleted");
    const [id, revision] = key.split("/");
    const item = board.find((t) => t.id === id);
    if (id && item?.revision !== Number(revision))
      throw Error("任务已改变，请重新打开");
    const back = async () => {
      await refresh();
      if (current()?.id === root.id && current()?.team) showBoard();
      else modal.close();
    };
    if (act === "boardItem") {
      const choices = board.filter((t) => t.id !== id);
      const dependencies = choices
        .map((t) =>
          field(
            t.title,
            "dep-" + t.id,
            item?.blockedBy.includes(t.id),
            "check",
          ),
        )
        .join("");
      return dialog(
        item ? "编辑任务 · v" + revision : "添加任务",
        field(
          "任务",
          "title",
          item?.title,
          "text",
          item?.title.length > 200
            ? 'required maxlength="256"'
            : 'required maxlength="200"',
        ) +
          field(
            "说明与验收条件",
            "description",
            item?.description,
            "area",
            'maxlength="16384" placeholder="例如，核对编号并记录所在文件"',
          ) +
          field(
            "写入范围，每行一个相对路径",
            "scopes",
            item?.writeScopes.join("\n"),
            "area",
            'placeholder="例如，docs 或 src/report.ts"',
          ) +
          (choices.length
            ? '<fieldset class="teamDeps"><legend>前置任务 · 可多选</legend>' +
              dependencies +
              "</fieldset>"
            : "") +
          (item
            ? btn("boardReload", "重新读取最新版本", "refresh-cw", id)
            : ""),
        async (a) => {
          const blockedBy = choices
            .filter((t) => a["dep-" + t.id])
            .map((t) => t.id);
          const writeScopes = String(a.scopes)
            .split(/\r?\n/)
            .map((p) => p.trim())
            .filter(Boolean);
          const description = String(a.description).trim() || a.title;
          if (item)
            await api("board", {
              id: root.id,
              item: {
                id,
                revision: item.revision,
                title: a.title,
                description,
                blockedBy,
                writeScopes,
              },
            });
          else {
            await api("team_task_create", {
              id: root.id,
              subject: a.title,
              description,
              blocked_by: blockedBy,
              write_scopes: writeScopes,
            });
            boardFilter = "all";
          }
          await back();
        },
      );
    }
    if (!item) throw Error("任务不存在");
    const action = act.slice("board-".length);
    const apply = async (owner?: string) => {
      await api("team_task_update", {
        id: root.id,
        task_id: id,
        expected_revision: item.revision,
        action,
        owner,
      });
      await back();
    };
    if (action === "delete") {
      return dialog(
        "删除任务",
        '<p class="teamDetail">将「' +
          esc(item.title) +
          "」移出任务板。仍有下游依赖的任务无法删除。</p>",
        () => apply(),
        "确认删除",
      );
    }
    if (action === "reassign") {
      const members = sessions()
        .filter((t) => t.parent === root.id && !t.archived)
        .map((t) => ({ id: t.id, name: t.agentName || t.title }));
      return dialog(
        "指派任务",
        select(
          "「" + esc(item.title) + "」的负责人",
          "owner",
          [
            { id: root.id, name: "主会话" },
            ...members,
            { id: "", name: "清除负责人，返回待处理" },
          ],
          item.assignee || root.id,
        ) +
          '<p class="teamHint">指派会将任务设为进行中。请另外发送消息给成员。</p>',
        (a) => apply(a.owner || undefined),
      );
    }
    return apply();
  }

  function filterBoard(filter: string) {
    boardFilter = filter;
    renderBoard();
  }
  return { renderBoard, showBoard, boardAction, teamLabels, filterBoard };
}
