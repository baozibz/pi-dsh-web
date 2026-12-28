import type { State, Session } from "../shared/types.ts";
import { $, esc, html, dialog, field, select } from "./ui.ts";
import type { Api } from "./transport.ts";
export function taskDialog({
  id,
  state,
  api,
  session,
  space,
  saved,
}: {
  id: string;
  state: State;
  api: Api;
  session: Partial<Session>;
  space: string;
  saved: (filter: string) => Promise<void>;
}) {
  const t: Partial<State["tasks"][number]> =
    state.tasks.find((t) => t.id === id) || {};
  const fields =
    field("名称", "name", t.name, "text", "required") +
    field("提示词", "prompt", t.prompt, "area", "required") +
    select("工作区", "space", state.spaces, t.space || space) +
    select(
      "投递到",
      "target",
      [
        { id: "new", name: "每次新建会话" },
        { id: "new_once", name: "首次新建，之后复用" },
        { id: "this_session", name: "已有会话" },
      ],
      t.target || "new",
    ) +
    select("目标会话 · 沿用该会话的后端和模型", "targetSession", [], "") +
    select(
      "执行后端",
      "backend",
      state.backends.filter((b) => b.enabled || b.id === t.backend),
      id ? t.backend || "pi" : session.backend || "pi",
    ) +
    select("模型", "model", state.models, t.model || session.model) +
    select(
      "运行方式",
      "kind",
      [
        { id: "interval", name: "按分钟重复" },
        { id: "cron", name: "Cron 表达式" },
        { id: "rrule", name: "日历规则 · RRULE" },
        { id: "once", name: "仅一次" },
      ],
      t.rrule ? "rrule" : t.cron ? "cron" : t.at ? "once" : "interval",
    ) +
    field("间隔（分钟）", "interval", t.interval || 60, "number", 'min="1"') +
    field("五段 Cron", "cron", t.cron || "0 9 * * 1-5") +
    field("Cron 时区", "zone", t.zone || "Asia/Shanghai") +
    field(
      "DTSTART 和 RRULE · 每行一项",
      "rrule",
      t.rrule ||
        "DTSTART;TZID=Asia/Shanghai:20250101T090000\nRRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
      "area",
    ) +
    '<p class="sub">自动化运行时，写入和命令需确认。已有会话会带入原对话上下文。</p>' +
    field(
      "本地时间",
      "at",
      t.at
        ? new Date(t.at - new Date(t.at).getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
        : "",
      "datetime-local",
    );
  dialog(id ? "编辑自动化任务" : "新建自动化任务", fields, async (a) => {
    await api("task", {
      id,
      name: a.name,
      prompt: a.prompt,
      model: a.model,
      backend: a.backend,
      space: a.space,
      cron: a.kind === "cron" ? a.cron : "",
      zone: a.zone,
      rrule: a.kind === "rrule" ? a.rrule : "",
      target: a.target,
      targetSession: a.target === "this_session" ? a.targetSession : undefined,
      state: t.state === "paused" ? "paused" : "on",
      at: a.kind === "once" ? new Date(a.at).getTime() : 0,
      interval: a.kind === "interval" ? a.interval : 0,
    });
    await saved(t.state === "paused" ? "paused" : "on");
  });
  const kind = $("[name=kind]");
  kind.onchange = () => {
    $("[name=zone]").parentElement.hidden = kind.value !== "cron";
    for (const key of ["interval", "cron", "at", "rrule"])
      $("[name=" + key + "]").parentElement.hidden =
        kind.value !== (key === "at" ? "once" : key);
  };
  kind.dispatchEvent(new Event("change"));
  const target = $("[name=target]"),
    dest = $("[name=targetSession]"),
    workspace = $("[name=space]");
  const syncDest = () => {
    const items = state.sessions.filter(
      (s) => s.space === workspace.value && !s.archived && !s.parent,
    );
    const selected = dest.value || t.targetSession || session.id;
    html(
      dest,
      items
        .map(
          (s) =>
            '<option value="' +
            esc(s.id) +
            '" ' +
            (s.id === selected ? "selected" : "") +
            ">" +
            esc(s.title) +
            "</option>",
        )
        .join("") || '<option value="">请先创建主会话</option>',
    );
    dest.parentElement.hidden = target.value !== "this_session";
    dest.required = target.value === "this_session";
    $("[name=model]").parentElement.hidden = target.value === "this_session";
    $("[name=backend]").parentElement.hidden = target.value === "this_session";
  };
  workspace.onchange = target.onchange = syncDest;
  syncDest();
}
