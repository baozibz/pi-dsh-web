import {
  appliesTo,
  hasExtensionAccess,
  type ExtensionInfo,
} from "../shared/extensions.ts";
import {
  shortcuts,
  chord,
  binding,
  caption,
  saveBinding,
  resetBindings,
  setupResize,
} from "./keyboard.ts";
import { createIcons, icons } from "lucide";
import { boardItems, inspectBoard } from "../shared/board.ts";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import type {
  BoardItem,
  Session,
  State,
  Options,
  Attachment,
  History,
  Live,
  Plugin,
} from "../shared/types.ts";
import type { Message } from "@earendil-works/pi-ai";
import { office, readChatFiles, bytes } from "./preview.ts";
function $(selector: "#prompt" | "#editor"): HTMLTextAreaElement;
function $(selector: "#modal"): HTMLDialogElement;
function $(selector: "#login" | "dialog form"): HTMLFormElement;
function $(selector: "#send"): HTMLButtonElement;
function $(
  selector: "#upload" | "#answer" | "#login input" | "#searchBox",
): HTMLInputElement;
function $(selector: `[name=${string}]`): HTMLInputElement;
function $(selector: string): HTMLElement;
function $(selector: string) {
  return document.querySelector<HTMLElement>(selector)!;
}
const esc = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (name: string) =>
  name ? '<i data-lucide="' + name + '"></i>' : "";
const btn = (
  act: string,
  label = "",
  glyph = "",
  id: string | number = "",
  cls = "",
  title = "",
) =>
  '<button type="button" data-act="' +
  act +
  '" data-id="' +
  esc(id) +
  '" class="' +
  cls +
  '" title="' +
  esc(title || label) +
  '">' +
  icon(glyph) +
  (label ? '<span class="clip">' + esc(label) + "</span>" : "") +
  "</button>";
const html = (target: string | Element, body: string) => {
  const el = typeof target === "string" ? $(target) : target;
  el.innerHTML = body;
  return el;
};
const draw = () => createIcons({ icons });
const promptBox = $("#prompt"),
  modal = $("#modal"),
  pop = $("#pop");
const textOf = (m: Message) =>
  typeof m.content === "string"
    ? m.content
    : (m.content || [])
        .filter((x) => x.type === "text")
        .map((x) => x.text)
        .join("\n");
const content = (m: Message) => (Array.isArray(m.content) ? m.content : []);
const time = (t: number) =>
  new Date(t).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const age = (t: number) => {
  const n = Math.floor((Date.now() - t) / 60000);
  return n < 1
    ? "刚刚"
    : n < 60
      ? n + "分钟前"
      : n < 1440
        ? Math.floor(n / 60) + "小时前"
        : time(t).split(" ")[0];
};
const md = (text: string) =>
  DOMPurify.sanitize(marked.parse(text || "", { breaks: true, async: false }), {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      "style",
      "img",
      "form",
      "button",
      "input",
      "textarea",
      "select",
      "video",
      "audio",
      "iframe",
      "object",
      "details",
      "dialog",
    ],
    FORBID_ATTR: ["style", "class", "id", "name"],
    ALLOW_DATA_ATTR: false,
  });
const mask = (v: string) =>
  state?.settings.mask
    ? String(v).replace(
        /\b(sk-|ghp_|github_pat_|Bearer )[a-zA-Z0-9_.-]{12,}/g,
        "$1••••••",
      )
    : v;
const textBlock = (v: string) => "<pre>" + esc(mask(v)) + "</pre>";
const empty = (title: string, glyph = "inbox", action = "") =>
  '<div class="zero">' + icon(glyph) + esc(title) + action + "</div>";
const row = (...parts: string[]) =>
  '<div class="row wrap">' + parts.join("") + "</div>";
const grow = '<span class="grow"></span>';
const field = (
  title: string,
  name: string,
  value: unknown = "",
  type = "text",
  attrs = "",
) =>
  "<label>" +
  esc(title) +
  (type === "area"
    ? '<textarea name="' +
      name +
      '" rows="5" ' +
      attrs +
      ">" +
      esc(value) +
      "</textarea>"
    : type === "check"
      ? '<input type="checkbox" name="' +
        name +
        '" ' +
        (value ? "checked" : "") +
        ">"
      : '<input name="' +
        name +
        '" type="' +
        type +
        '" value="' +
        esc(value) +
        '" ' +
        attrs +
        ">") +
  "</label>";
const select = (
  label: string,
  name: string,
  items: { id: string; name?: string }[],
  current: string,
) =>
  "<label>" +
  label +
  '<select name="' +
  name +
  '">' +
  items
    .map(
      (x) =>
        '<option value="' +
        esc(x.id) +
        '" ' +
        (x.id === current ? "selected" : "") +
        ">" +
        esc(x.name || x.id) +
        "</option>",
    )
    .join("") +
  "</select></label>";
let timer: ReturnType<typeof setTimeout>;
function toast(message: string) {
  clearTimeout(timer);
  const el = modal.open ? $("#formError") : $("#toast");
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  timer = setTimeout(() => (el.hidden = true), 5200);
}
async function api(op: string, args = {}) {
  const res = await fetch("/api/" + op, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = await res.json();
  if (res.status === 401) {
    $("#gate").hidden = false;
    $("#app").hidden = true;
    modal.close();
    source?.close();
  }
  if (!res.ok) throw Error(data.error);
  return data;
}
const guard =
  <T extends unknown[]>(fn: (...args: T) => unknown) =>
  async (...args: T) => {
    try {
      return await fn(...args);
    } catch (e) {
      toast(e.message);
    }
  };
function dialog(
  title: string,
  body: string,
  save?: (data: Record<string, any>) => unknown,
  caption = "保存",
) {
  modal.close();
  html(
    modal,
    "<header><h3>" +
      esc(title) +
      "</h3>" +
      btn("close", "", "x", "", "", "关闭") +
      "</header><form>" +
      body +
      '<p class="danger" id="formError" hidden></p>' +
      (save
        ? "<footer>" +
          btn("close", "取消") +
          '<button class="primary">' +
          esc(caption) +
          "</button></footer>"
        : "") +
      "</form>",
  );
  modal.showModal();
  draw();
  $("dialog form").onsubmit = guard(async (e) => {
    e.preventDefault();
    if (!save) return;
    const form = e.target as HTMLFormElement,
      button = form.querySelector<HTMLButtonElement>("button.primary");
    button.disabled = true;
    try {
      const data: Record<string, unknown> = Object.fromEntries(
        new FormData(form),
      );
      for (const c of form.querySelectorAll<HTMLInputElement>(
        "[type=checkbox]",
      ))
        data[c.name] = c.checked;
      await save(data);
      if (form.isConnected) modal.close();
    } finally {
      button.disabled = false;
    }
  });
}
const ask = (
  title: string,
  label: string,
  value: string,
  fn: (value: string) => unknown,
  type = "text",
) =>
  dialog(title, field(label, "value", value, type, "required"), (x) =>
    fn(x.value),
  );
function menu(anchor: HTMLElement, items: (string | number)[][]) {
  html(
    pop,
    items
      .map((a) =>
        a
          ? btn(
              String(a[0]),
              String(a[1]),
              String(a[2] || ""),
              a[3],
              String(a[4] || ""),
            )
          : "<hr>",
      )
      .join("") || "<small>暂无内容</small>",
  );
  pop.hidden = false;
  draw();
  const r = anchor.getBoundingClientRect();
  pop.style.left =
    Math.max(5, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + "px";
  pop.style.top =
    (r.bottom + pop.offsetHeight < innerHeight - 4
      ? r.bottom + 4
      : Math.max(4, r.top - pop.offsetHeight - 4)) + "px";
}
function download(file: string, value: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([value], { type: "text/plain;charset=utf-8" }),
  );
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const narrow = matchMedia("(max-width:760px)");
narrow.addEventListener("change", () => {
  $("#app").classList.toggle("fold", narrow.matches);
});
let state: State,
  source: EventSource,
  sid = "",
  space = "default",
  view = "chat",
  messages: Message[] = [],
  changes: History["changes"] = [],
  files: Attachment[] = [],
  collapsed = new Set(),
  draft: Partial<Session> = {},
  filter = "current",
  partial: Live = {},
  queue: string[] = [],
  trace = false,
  tab = "",
  taskFilter = "on",
  pluginFilter = "all",
  prefsTab = "models",
  freshness = 0,
  query = "",
  folder = ".",
  term: Terminal,
  socket: WebSocket,
  fit: FitAddon,
  resize: ResizeObserver,
  sticky = true,
  editFile: { path: string; original: string } | null = null;
const current = (): Partial<Session> =>
  state.sessions.find((x) => x.id === sid) || draft;
const spaceOf = (id: string) =>
  state.spaces.find((x) => x.id === id) || state.spaces[0];
const byId = <K extends "spaces" | "models" | "plugins" | "sessions" | "tasks">(
  kind: K,
  id: string,
): State[K][number] => state[kind].find((x) => x.id === id);
const hasRun = () => current().status === "running";
function resetDraft() {
  draft = {
    backend:
      state.openCodeEnabled && localStorage.backend === "opencode"
        ? "opencode"
        : "pi",
    model:
      state.models.find((x) => x.id === localStorage.model)?.id ||
      state.models[0].id,
    mode: "normal",
    profile: state.settings.defaultProfile || "standard",
    permission: localStorage.permission || "workspace",
    thinking: "off",
    preset: "",
    todos: [],
    goal: "",
  };
}
function theme() {
  document.documentElement.dataset.theme =
    !localStorage.theme || localStorage.theme === "auto"
      ? matchMedia("(prefers-color-scheme:dark)").matches
        ? "dark"
        : "light"
      : localStorage.theme;
}
async function refresh() {
  const n = ++freshness;
  const result = await api("state");
  if (n !== freshness) return;
  state = result;
  if (!draft.model || !byId("models", draft.model)) resetDraft();
  if (!byId("spaces", space)) space = "default";
  if (sid && !byId("sessions", sid)) {
    sid = "";
    messages = [];
    changes = [];
    partial = {};
  }
  renderSidebar();
  selectors();
  renderApproval();
  renderRun();
  renderBoard();
  if (
    view !== "chat" &&
    !(
      view === "prefs" &&
      ["general", "search"].includes(prefsTab) &&
      $("#page [data-act=savePrefs], #page [data-act=saveSearch]")
    )
  )
    renderPage();
  draw();
}
function shortcutPlugins() {
  return state.plugins.filter(
    (p) => p.enabled && localStorage["pin:" + p.id] === "yes",
  );
}
function teamLabels(t: BoardItem, root: Session, ready: boolean) {
  const member = byId("sessions", t.assignee);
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
function teamActivity() {
  const root = byId("sessions", current().parent || sid);
  if (!root?.team) return "";
  const tasks = boardItems(root).filter((t) => t.status !== "deleted");
  const { inspect } = inspectBoard(tasks);
  const expanded = new Set(
    Array.from(
      document.querySelectorAll<HTMLDetailsElement>(
        "#teamActivity details[open]",
      ),
      (el) => el.dataset.task,
    ),
  );
  const done = tasks.filter((t) => t.status === "done").length;
  return (
    '<section id="teamActivity">' +
    row(
      "<h3>共享任务 · " + done + " / " + tasks.length + "</h3>",
      grow,
      root.id === sid
        ? btn("team", "任务板", "users")
        : btn("session", "主会话", "arrow-up-right", root.id),
    ) +
    tasks
      .map((t) => {
        const { owner, status } = teamLabels(t, root, inspect(t).ready);
        return (
          '<details data-task="' +
          esc(t.id) +
          '" ' +
          (expanded.has(t.id) ? "open" : "") +
          "><summary>" +
          esc(t.title) +
          " · " +
          status +
          '</summary><p class="teamDetail">' +
          esc(t.description) +
          '</p><p class="sub">负责人 · ' +
          esc(owner) +
          " · v" +
          t.revision +
          "</p></details>"
        );
      })
      .join("") +
    "</section>"
  );
}
function activityPanel() {
  const item = current();
  const rows = sid
    ? state.sessions.filter((x) => x.id === sid || x.parent === sid)
    : [];
  const stats = messages.reduce(
    (sum, m) => {
      if (m.role === "assistant" && m.usage) {
        sum.input += m.usage.input;
        sum.output += m.usage.output;
        sum.cache += m.usage.cacheRead || 0;
      }
      return sum;
    },
    { input: 0, output: 0, cache: 0 },
  );
  html(
    "#tools",
    row("<h3>环境</h3>", grow, btn("space", "编辑", "pencil", space)) +
      entry(
        "folder",
        spaceOf(space).name,
        spaceOf(space).path,
        btn("panel", "文件", "folder", "files"),
      ) +
      (sid
        ? entry(
            "cpu",
            item.model,
            "输入 " +
              stats.input +
              " · 输出 " +
              stats.output +
              " · 缓存读取 " +
              stats.cache,
          ) +
          row(
            btn("goal", "目标", "target"),
            btn("todo", "清单", "list-checks"),
            btn("agents", "子会话", "network"),
          ) +
          (item.goal
            ? '<p class="sub">' +
              esc(item.goal) +
              (item.goalPaused ? " · 已暂停" : "") +
              "</p>"
            : "") +
          (item.todos || [])
            .map((t) => "<p>" + (t.done ? "☑ " : "☐ ") + esc(t.text) + "</p>")
            .join("") +
          teamActivity() +
          "<h3>活动 · " +
          rows.length +
          "</h3>" +
          rows
            .map((x) =>
              entry(
                x.parent ? "bot" : "message-circle",
                x.title,
                (state.approvals.some((a) => a.sid === x.id)
                  ? "待确认"
                  : statuses[x.status]) +
                  " · " +
                  age(x.updated),
                btn("session", "查看", "arrow-right", x.id),
              ),
            )
            .join("") +
          "<h3>交付与变更</h3>" +
          [
            ...new Set([
              ...messages
                .filter(
                  (m) =>
                    m.role === "toolResult" &&
                    m.toolName === "present" &&
                    !m.isError,
                )
                .map(textOf),
              ...changes.filter((c) => !c.undone).map((c) => c.path),
            ]),
          ]
            .map((path) => btn("present", path, "file-check", path, "file"))
            .join("") +
          btn("panel", "检查变更", "file-diff", "changes")
        : empty("发送第一条消息后可查看会话活动")),
  );
  draw();
}
function renderShortcutHints() {
  $("#fresh").title = caption("new");
  $('#side [data-act="search"]').title = "搜索会话 · " + caption("search");
}
function renderSidebar() {
  renderShortcutHints();
  html(
    "#shortcuts",
    runtimeCommands()
      .map((c) =>
        btn("extensionCommand", c.title, "blocks", c.path, "", c.path),
      )
      .join("") +
      shortcutPlugins()
        .map((p) =>
          btn(
            "shortcut",
            p.name,
            p.type === "skill" ? "sparkles" : "blocks",
            p.id,
          ),
        )
        .join(""),
  );
  if (tab === "activity") activityPanel();
  const match = (s: Session) =>
    filter === "archived"
      ? s.archived
      : !s.archived && (filter !== "pin" || s.pin);
  html(
    "#sessions",
    state.spaces
      .map((w) => {
        const selected = w.id === space;
        const sessions = state.sessions.filter(
          (s) => s.space === w.id && match(s),
        );
        return (
          '<button class="folder" data-act="workspace" data-id="' +
          w.id +
          '">' +
          icon(collapsed.has(w.id) ? "folder" : "folder-open") +
          '<span class="clip">' +
          esc(w.name) +
          "</span>" +
          grow +
          '<span class="hover" data-act="workspaceMenu" data-id="' +
          w.id +
          '">' +
          icon("ellipsis") +
          "</span></button>" +
          (collapsed.has(w.id)
            ? ""
            : (!sid && selected && view === "chat"
                ? btn("new", "新会话", "", w.id, "item active")
                : "") +
              sessions
                .map(
                  (s) =>
                    '<button data-act="session" data-id="' +
                    s.id +
                    '" class="item ' +
                    (view === "chat" && s.id === sid ? "active" : "") +
                    '">' +
                    (s.pin
                      ? icon("pin")
                      : s.parent
                        ? icon("corner-down-right")
                        : "") +
                    '<span class="clip">' +
                    esc(s.title) +
                    "</span>" +
                    grow +
                    (state.approvals.some((a) => a.sid === s.id)
                      ? '<small class="danger">待确认</small>'
                      : s.status === "running"
                        ? '<i class="blink"></i>'
                        : '<small class="time">' +
                          age(s.updated) +
                          "</small>") +
                    '<span class="hover" data-act="sessionMenu" data-id="' +
                    s.id +
                    '">' +
                    icon("ellipsis") +
                    "</span></button>",
                )
                .join(""))
        );
      })
      .join(""),
  );
  for (const btn of document.querySelectorAll<HTMLButtonElement>("nav button"))
    btn.classList.toggle("selected", btn.dataset.act === view);
}
const chooser = (id: string, text: string, glyph: string) =>
  html(
    id,
    icon(glyph) +
      '<span class="clip">' +
      esc(text) +
      "</span>" +
      icon("chevron-down"),
  );
function selectors() {
  const s = current(),
    running = hasRun(),
    emptyPage = !messages.length && !running && !s.workflow && !s.error;
  $("#chat").classList.toggle("empty", emptyPage);
  html(
    "#sessionTitle",
    sid
      ? '<span class="clip">' +
          esc(s.title) +
          "</span>" +
          btn("sessionMenu", "", "ellipsis", sid, "", "会话操作")
      : "",
  );
  html(
    "#barTools",
    sid
      ? btn(
          "trace",
          trace ? "对话" : "轨迹",
          trace ? "messages-square" : "route",
        ) +
          (state.jobCounts?.[sid]
            ? btn(
                "panel",
                "后台 " +
                  state.jobCounts[sid].running +
                  "/" +
                  state.jobCounts[sid].total,
                "square-terminal",
                "jobs",
                "",
                "运行中 / 全部后台任务",
              )
            : "") +
          btn("todo", "清单", "list-checks") +
          btn("agents", "", "network", sid, "", "子会话与工作流") +
          btn("export", "", "download", sid, "", "导出")
      : "",
  );
  html(
    "#selectors",
    (!sid ? btn("chooseSpace", spaceOf(space).name, "folder-open") : "") +
      btn(
        "backend",
        s.backend === "opencode" ? "OpenCode" : "Pi",
        "cpu",
        "",
        "",
        "切换执行后端",
      ) +
      btn(
        "mode",
        s.mode === "plan"
          ? "计划模式"
          : profiles.find((p) => p.id === s.profile)?.name || "标准模式",
        "shapes",
      ) +
      (s.preset ? btn("preset", "自定义角色", "user") : "") +
      (s.goal ? btn("goal", s.goal.slice(0, 24), "target") : ""),
  );
  for (const b of document.querySelectorAll("#selectors button"))
    b.insertAdjacentHTML("beforeend", icon("chevron-down"));
  chooser(
    "#permission",
    {
      ask: "修改前询问",
      read: "仅可查看",
      workspace: "工作区内修改",
      full: "完全权限",
    }[s.permission],
    "shield-check",
  );
  chooser("#model", s.model, "");
  $("#thinking").hidden = !byId("models", s.model)?.reasoning;
  chooser(
    "#thinking",
    { off: "不思考", low: "低", medium: "中", high: "高", max: "最大" }[
      s.thinking
    ] || "思考",
    "brain",
  );
  html(
    "#meter",
    sid
      ? "<span>" +
          messages.filter((x) => x.role === "user").length +
          " 轮 · " +
          (s.steps || 0) +
          " 步</span>" +
          grow +
          (s.summary ? "已压缩 · " : "") +
          (s.usage || 0).toLocaleString() +
          " tokens · 上下文 " +
          (byId("models", s.model)?.context || 0).toLocaleString()
      : "",
  );
  updateSend();
}
function updateSend() {
  const running = hasRun(),
    typed = promptBox.value.trim() || files.length;
  const send = $("#send");
  send.disabled = !typed && !running;
  send.classList.toggle("stop", running && !typed);
  send.title = running
    ? typed
      ? "排队发送 · Ctrl Enter 插入"
      : "停止生成"
    : "发送";
  html(send, icon(running ? (typed ? "list-plus" : "square") : "arrow-up"));
  draw();
}
function renderRun() {
  const s = current();
  const workflow = s.workflow;
  const summary = workflow
    ? '<div class="notice"><strong>工作流 · ' +
      workflow.outputs.length +
      " / " +
      workflow.steps.length +
      "</strong>" +
      workflow.steps
        .map((step, i) => {
          const output = workflow.outputs[i];
          return output
            ? "<details><summary>" +
                esc(step) +
                " · " +
                esc(output.status) +
                "</summary>" +
                textBlock(output.result) +
                btn("session", "打开子会话", "", output.id) +
                "</details>"
            : '<div class="clip">' + (i + 1) + ". " + esc(step) + "</div>";
        })
        .join("") +
      "</div>"
    : "";
  html(
    "#run",
    summary +
      (hasRun()
        ? '<span class="blink"></span> ' + esc(partial.tool || "正在处理")
        : s.error
          ? '<div class="danger">' + esc(s.error) + "</div>"
          : s.status === "aborted"
            ? "已停止"
            : s.status === "interrupted"
              ? "服务重启，上次执行已中断"
              : ""),
  );
  html(
    "#queue",
    queue
      .map((t) => '<div class="clip">已排队 · ' + esc(t) + "</div>")
      .join(""),
  );
}
function renderApproval() {
  const req = state.approvals.find((r) => r.sid === sid);
  if ($("#approvals").dataset.request === (req?.id || "")) return;
  $("#approvals").dataset.request = req?.id || "";
  html(
    "#approvals",
    !req
      ? ""
      : "<article><b>" +
          esc(req.kind) +
          "</b>" +
          textBlock(req.detail) +
          (req.kind === "提问"
            ? '<input id="answer" placeholder="输入答复">'
            : "") +
          row(
            grow,
            btn("reject", "拒绝", "", req.id),
            btn(
              "approve",
              req.kind === "提问" ? "回复" : "允许一次",
              "",
              req.id,
              "primary",
            ),
          ) +
          "</article>",
  );
}
const think = (value: string) =>
  value
    ? "<details><summary>思考过程</summary>" + textBlock(value) + "</details>"
    : "";
function closingCards(i: number, text: string) {
  if (!text || hasRun() || i !== messages.length - 1) return "";
  const changed = changes.filter(
    (c) =>
      !c.undone &&
      c.time >=
        (messages.slice(0, i).findLast((m) => m.role === "user")?.timestamp ||
          0),
  );
  const changedPaths = new Set([
    ...changed.map((c) => c.path),
    ...(current().gitChanges || []).map((c) => c.path),
  ]);
  let result = changedPaths.size
    ? row(
        btn(
          "panel",
          "查看改动 · " + changedPaths.size + " 个文件",
          "file-diff",
          "changes",
          "outline",
        ),
      )
    : "";
  if (
    state.settings.recommendations === false ||
    localStorage["hideCard:" + sid] === String(i)
  )
    return result;
  const idx = catalog.findIndex(
    (p, k) =>
      !state.plugins.some((x) => x.name === p.name) &&
      [/(代码|改动|审查|diff)/i, /(测试|验证|test)/i, /中文/][k]?.test(text),
  );
  if (idx >= 0 || text.length > 450) {
    result +=
      '<div class="row wrap suggestion">' +
      (idx >= 0
        ? btn("install", "安装插件 · " + catalog[idx].name, "blocks", idx)
        : btn("saveReply", "创建 Markdown 页面", "file-plus", i)) +
      btn("hideCard", "", "x", i, "", "忽略建议") +
      "</div>";
  }
  return result;
}
function renderMessage(m: Message, i: number) {
  const parts = content(m),
    text = mask(textOf(m));
  if (m.role === "toolResult" && m.toolName === "present" && !m.isError)
    return entry(
      "file-check",
      text,
      "交付文件",
      btn("present", "预览", "eye", text) +
        btn("downloadFile", "下载", "download", text),
    );
  if (m.role === "toolResult")
    return (
      '<details class="' +
      (m.isError ? "danger" : "") +
      '"><summary>' +
      esc(m.toolName) +
      " · " +
      (m.isError ? "失败" : "已执行") +
      "</summary>" +
      textBlock(text) +
      "</details>"
    );
  const tools = parts
    .filter((c) => c.type === "toolCall")
    .map(
      (c) =>
        "<details><summary>调用 " +
        esc(c.name) +
        "</summary>" +
        textBlock(JSON.stringify(c.arguments, null, 2)) +
        "</details>",
    )
    .join("");
  const reasoning = parts
    .filter((c) => c.type === "thinking")
    .map((c) => think(c.thinking))
    .join("");
  const imgs = parts
    .filter(
      (c): c is import("@earendil-works/pi-ai").ImageContent =>
        c.type === "image" && /^image\/(png|webp|jpeg|gif)$/.test(c.mimeType),
    )
    .map(
      (c) =>
        '<img src="data:' +
        c.mimeType +
        ";base64," +
        esc(c.data) +
        '" alt="附件">',
    )
    .join("");
  const user = m.role === "user";
  const actions =
    btn("copy", "", "copy", i, "", "复制") +
    (!user
      ? btn(
          "rateGood",
          "",
          "thumbs-up",
          i,
          current().feedback?.[i]?.rating === "good" ? "selected" : "",
          "好的回答",
        ) +
        btn(
          "rateBad",
          "",
          "thumbs-down",
          i,
          current().feedback?.[i]?.rating === "bad" ? "selected" : "",
          "有问题的回答",
        )
      : "") +
    (!user ? btn("saveReply", "", "file-down", i, "", "保存到工作区") : "") +
    btn("quote", "", "quote", i, "", "引用消息") +
    btn("branch", "", "git-fork", i, "", "从这里分支") +
    (user
      ? btn("rewrite", "", "pencil", i, "", "编辑并回退")
      : btn("retry", "", "refresh-cw", i, "", "重新生成"));
  return (
    '<article class="msg ' +
    (user ? "user" : "assistant") +
    '">' +
    reasoning +
    tools +
    imgs +
    (text
      ? user
        ? '<div class="bubble">' + esc(text) + "</div>"
        : '<div class="markdown">' + md(text) + "</div>"
      : "") +
    (!user &&
    text &&
    current().mode === "plan" &&
    i === messages.length - 1 &&
    !hasRun()
      ? row(
          btn("viewPlan", "查看计划", "map", i),
          btn("executePlan", "确认并执行", "play", i, "outline"),
        )
      : "") +
    (text || user
      ? '<div class="meta">' +
        time(m.timestamp || Date.now()) +
        actions +
        "</div>"
      : "") +
    (!user ? closingCards(i, text) : "") +
    "</article>"
  );
}
let traceQuery = "",
  expandedCalls = false,
  expandedTurns = true,
  scaled = true;
function trajectory() {
  const groups: {
    index: number;
    role: string;
    body: string;
    duration: number;
    error: boolean;
    time: number;
    tokens: number;
  }[][] = [];
  for (const [index, m] of messages.entries()) {
    if (!groups.length || m.role === "user") groups.push([]);
    const duration = (m as Message & { durationMs?: number }).durationMs;
    const role =
      m.role === "user"
        ? "用户"
        : m.role === "assistant"
          ? "助手"
          : m.role === "toolResult"
            ? "工具 · " + m.toolName
            : "系统";
    const body = mask(
      JSON.stringify(
        m,
        (k, v) =>
          k === "data" && typeof v === "string" && v.length > 4096
            ? "[附件已折叠]"
            : v,
        2,
      ),
    );
    groups.at(-1).push({
      index,
      role,
      body,
      duration,
      time: m.timestamp,
      error:
        m.role === "toolResult"
          ? m.isError
          : m.role === "assistant" && m.stopReason === "error",
      tokens: m.role === "assistant" ? m.usage?.totalTokens : 0,
    });
  }
  const seconds = (duration: number) =>
    duration >= 1000 ? (duration / 1000).toFixed(2) + " s" : duration + " ms";
  const key = traceQuery.trim().toLowerCase();
  const rows = groups
    .map((group, n) => {
      const visible = group.filter(
        (r) => !key || (r.role + " " + r.body).toLowerCase().includes(key),
      );
      if (!visible.length) return "";
      const timeline = group
        .map(
          (r) =>
            '<button type="button" data-act="traceRow" data-id="' +
            r.index +
            '" title="' +
            esc(
              r.role + (r.duration != null ? " · " + seconds(r.duration) : ""),
            ) +
            '" style="flex:' +
            (scaled ? Math.max(1, r.duration || 1) : 1) +
            '" class="' +
            (r.error
              ? "failure"
              : r.role === "助手"
                ? "llm"
                : r.role === "用户"
                  ? "human"
                  : "tool") +
            '"></button>',
        )
        .join("");
      return (
        '<details class="traceTurn" ' +
        (expandedTurns || key ? "open" : "") +
        "><summary>第 " +
        (n + 1) +
        " 轮 · " +
        time(group[0].time) +
        " · " +
        group.reduce((n, r) => n + (r.tokens || 0), 0) +
        ' tokens</summary><div class="durationBar">' +
        timeline +
        "</div>" +
        visible
          .map(
            (r) =>
              '<details id="trace-' +
              r.index +
              '" ' +
              (expandedCalls || key ? "open" : "") +
              '><summary class="' +
              (r.error ? "danger" : "") +
              '">' +
              esc(r.role) +
              (r.duration != null ? " · " + seconds(r.duration) : "") +
              "</summary>" +
              textBlock(r.body) +
              "</details>",
          )
          .join("") +
        "</details>"
      );
    })
    .join("");
  html("#traceRows", rows || empty("无匹配事件", "search"));
  draw();
}
function tracePanel() {
  html(
    "#messages",
    '<div id="traceBar" class="row wrap"><input type="search" id="traceSearch" placeholder="搜索轨迹" value="' +
      esc(traceQuery) +
      '">' +
      btn("traceTurns", expandedTurns ? "收起轮次" : "展开轮次") +
      btn("traceCalls", expandedCalls ? "收起调用" : "展开调用") +
      btn("traceScale", scaled ? "实际时长" : "等宽") +
      '</div><div id="traceRows"></div>',
  );
  $("#traceSearch").oninput = (e) => {
    traceQuery = (e.target as HTMLInputElement).value;
    trajectory();
  };
  trajectory();
}
function renderThread() {
  if (trace) {
    tracePanel();
    renderPartial();
    return;
  }
  html("#messages", messages.map(renderMessage).join(""));
  for (const block of document.querySelectorAll(".markdown pre"))
    block.insertAdjacentHTML(
      "afterbegin",
      btn("copyCode", "", "copy", "", "", "复制代码"),
    );
  renderPartial();
  draw();
}
function scrollDown() {
  if (sticky) $("#stream").scrollTop = $("#stream").scrollHeight;
}
function renderPartial() {
  html(
    "#partial",
    think(partial.thinking) +
      '<div class="markdown">' +
      md(mask(partial.text || "")) +
      "</div>",
  );
  scrollDown();
}
async function loadHistory() {
  const id = sid;
  if (!id) return;
  const h: History = await api("history", { id });
  if (id !== sid) return;
  messages = h.messages;
  partial = h.live;
  changes = h.changes;
  if (tab === "activity") activityPanel();
  const idx = state.sessions.findIndex((s) => s.id === id);
  if (idx >= 0) state.sessions[idx] = h.session;
  renderThread();
  selectors();
  renderRun();
  renderApproval();
  scrollDown();
}
function navigate(name: string) {
  if (name !== "chat" && !closeDrawer()) return;
  view = name;
  $("#chat").hidden = name !== "chat";
  $("#page").hidden = name === "chat";
  $("main").classList.toggle("pages", name !== "chat");
  if (narrow.matches) $("#app").classList.add("fold");
  if (name !== "chat") {
    renderPage();
  }
  renderSidebar();
  draw();
}
async function openSession(id = "", newSpace = space) {
  if (id && !byId("sessions", id)) await refresh();
  const next = id ? byId("sessions", id)?.space : newSpace;
  if (!next) return;
  if (next !== space) {
    if (!closeDrawer()) return;
    folder = ".";
  }
  if (sid !== id) {
    sessionStorage["draft:" + sid] = promptBox.value;
    promptBox.value = sessionStorage["draft:" + id] || "";
    files = [];
    renderFiles();
  }
  space = next;
  collapsed.delete(space);
  sid = id;
  unboundJobs = false;
  localStorage.sid = id;
  localStorage.space = space;
  trace = false;
  traceQuery = "";
  messages = [];
  changes = [];
  partial = {};
  queue = [];
  sticky = true;
  if (!id) resetDraft();
  navigate("chat");
  renderThread();
  selectors();
  renderRun();
  renderApproval();
  if (id) await loadHistory();
  if (tab && !["terminal", "files"].includes(tab)) await panel(tab);
  resizeInput();
  if (!narrow.matches) promptBox.focus();
}
async function update(attrs: Partial<Session>, id = sid) {
  if (id) {
    await api("update", { id, ...attrs });
    await refresh();
  } else {
    Object.assign(draft, attrs);
    renderSidebar();
    selectors();
    draw();
  }
}
function events() {
  source?.close();
  source = new EventSource("/api/events");
  let timeout: ReturnType<typeof setTimeout>, raf: number;
  const sync = () => {
    clearTimeout(timeout);
    timeout = setTimeout(guard(refresh), 65);
  };
  for (const ev of [
    "sessions",
    "refresh",
    "tasks",
    "approval",
    "queued",
    "jobs",
    "warning",
    "delta",
    "tool",
    "message",
    "finished",
  ])
    source.addEventListener(
      ev,
      guard(async (e) => {
        const data = JSON.parse((e as MessageEvent).data);
        if (["sessions", "refresh", "tasks", "approval"].includes(ev)) {
          sync();
          return;
        }
        if (ev === "jobs") {
          const previous = state.jobCounts?.[sid];
          state.jobCounts = data.counts || {};
          if (
            JSON.stringify(previous) !== JSON.stringify(state.jobCounts[sid])
          ) {
            selectors();
            draw();
          }
          if (
            tab === "jobs" &&
            space === data.space &&
            (data.sid || "") === jobsOwner()
          )
            await renderJobs();
          return;
        }
        if (ev === "warning") {
          toast(data.message);
          return;
        }
        if (data.sid !== sid) return;
        if (ev === "delta") {
          partial[data.key as keyof Live] =
            (partial[data.key as keyof Live] || "") + data.chunk;
          if (!raf)
            raf = requestAnimationFrame(() => {
              raf = null;
              renderPartial();
            });
        }
        if (ev === "tool") {
          partial.tool = "执行 " + data.name;
          renderRun();
        }
        if (ev === "message") {
          if (data.message.role === "user") queue.shift();
          if (data.message.role === "assistant") partial = {};
          messages.push(data.message);
          renderThread();
          renderRun();
        }
        if (ev === "queued") {
          queue.push(data.text);
          renderRun();
        }
        if (ev === "finished") {
          queue = [];
          await loadHistory();
          if (tab === "changes") await panel(tab);
        }
      }),
    );
  source.onerror = () => ($("#connection").textContent = "正在重连");
  source.onopen = guard(async () => {
    $("#connection").textContent = "";
    await refresh();
    await loadHistory();
  });
}
import { catalog, profiles, validProfile } from "../shared/catalog.ts";
const types = {
  mcp: "MCP 服务",
  prompt: "全局指令",
  skill: "技能",
  preset: "Agent 角色",
};
function tabs(items: Record<string, string>, value: string, act: string) {
  return (
    '<div class="tabs">' +
    Object.entries(items)
      .map(([key, name]) =>
        btn(act, String(name), "", key, key === value ? "selected" : ""),
      )
      .join("") +
    "</div>"
  );
}
const statuses = {
  running: "运行中",
  idle: "等待中",
  done: "已完成",
  error: "失败",
  interrupted: "已中断",
  aborted: "已停止",
};
function entry(glyph: string, title: string, subtitle: string, actions = "") {
  return (
    '<div class="entry"><span class="tile">' +
    icon(glyph) +
    '</span><div class="grow"><div>' +
    esc(title) +
    "</div><p>" +
    esc(subtitle) +
    "</p></div>" +
    actions +
    "</div>"
  );
}
const pageHeader = (title: string, right: string) =>
  "<header><h2>" + title + "</h2>" + right + "</header>";
function renderPage() {
  const scroll = $("#page").scrollTop;
  if (view === "tasks") {
    const stages: Record<string, string> = {
      on: "已开启",
      paused: "已暂停",
      ended: "已结束",
      all: "全部",
    };
    const tasks = state.tasks.filter(
      (t) => taskFilter === "all" || t.state === taskFilter,
    );
    html(
      "#page",
      pageHeader(
        "自动化任务",
        btn("createTask", "新建", "plus", "", "primary"),
      ) +
        tabs(stages, taskFilter, "taskFilter") +
        '<input id="taskSearch" placeholder="搜索自动化任务" value="' +
        esc(query) +
        '">' +
        (tasks
          .map((t) =>
            entry(
              "clock-3",
              t.name,
              (t.running ? "运行中" : stages[t.state]) +
                " · " +
                spaceOf(t.space).name +
                " · " +
                (t.rrule
                  ? "RRULE · " + t.rrule.split("\n").at(-1).slice(6, 48)
                  : t.cron
                    ? t.cron + " " + t.zone
                    : t.interval
                      ? "每 " + t.interval + " 分钟"
                      : "单次") +
                " · " +
                {
                  new: "每次新会话",
                  new_once: "复用独立会话",
                  this_session: "已有会话",
                }[t.target || "new"] +
                (t.state === "on" ? " · 下次 " + time(t.next) : "") +
                (t.error ? " · " + t.error : ""),
              (t.running && t.session
                ? btn("session", "正在执行", "", t.session)
                : "") +
                (t.receipts?.length || (t.session && !t.running)
                  ? btn(
                      "taskLog",
                      "查看记录" +
                        (t.receipts?.length ? " · " + t.receipts.length : ""),
                      "",
                      t.id,
                    )
                  : "") +
                btn("runTask", "", "play", t.id, "", "立即运行") +
                btn(
                  "toggleTask",
                  "",
                  t.state === "on" ? "pause" : "rotate-ccw",
                  t.id,
                  "",
                  "暂停或恢复",
                ) +
                btn("createTask", "", "pencil", t.id, "", "编辑") +
                btn("deleteTask", "", "trash-2", t.id, "danger", "删除"),
            ),
          )
          .join("") ||
          empty(
            "没有" +
              (taskFilter === "all" ? "" : stages[taskFilter]) +
              "的自动化任务",
            "calendar-clock",
            btn("createTask", "新建自动化任务", "", "", "outline"),
          )),
    );
    $("#taskSearch").oninput = (e) => {
      query = (e.target as HTMLInputElement).value;
      filterTasks();
    };
    filterTasks();
  } else if (view === "plugins") {
    const list = state.plugins.filter(
      (p) => pluginFilter === "all" || p.type === pluginFilter,
    );
    html(
      "#page",
      pageHeader(
        "插件",
        row(
          btn("refresh", "刷新", "refresh-cw", "", "outline"),
          pluginFilter === "runtime"
            ? btn("extensionHelp", "接入插件", "book-open", "", "primary")
            : btn("addPlugin", "添加插件", "plus", "", "primary"),
        ),
      ) +
        tabs(
          { all: "已安装", runtime: "运行时插件", discover: "发现", ...types },
          pluginFilter,
          "pluginFilter",
        ) +
        (pluginFilter === "runtime"
          ? runtimePage()
          : pluginFilter === "discover"
            ? catalog
                .map((p, i) =>
                  entry(
                    "package",
                    p.name,
                    p.content,
                    state.plugins.some((x) => x.name === p.name)
                      ? "已安装"
                      : btn("install", "安装", "download", i, "outline"),
                  ),
                )
                .join("")
            : list
                .map((p) =>
                  entry(
                    p.type === "mcp" ? "plug" : "blocks",
                    p.name,
                    types[p.type] + " · " + (p.enabled ? "已启用" : "已停用"),
                    (p.type === "mcp"
                      ? btn("probePlugin", "探测", "activity", p.id)
                      : "") +
                      btn(
                        "togglePlugin",
                        p.enabled ? "停用" : "启用",
                        "",
                        p.id,
                        "outline",
                      ) +
                      btn(
                        "pinPlugin",
                        "",
                        localStorage["pin:" + p.id] === "yes"
                          ? "pin-off"
                          : "pin",
                        p.id,
                        "",
                        localStorage["pin:" + p.id] === "yes"
                          ? "取消固定"
                          : "固定到侧栏",
                      ) +
                      btn("addPlugin", "", "settings-2", p.id, "", "配置") +
                      btn(
                        "deletePlugin",
                        "",
                        "trash-2",
                        p.id,
                        "danger",
                        "卸载",
                      ),
                  ),
                )
                .join("") ||
              empty(
                "暂无插件",
                "blocks",
                btn("pluginFilter", "浏览更多插件", "", "discover", "outline"),
              )),
    );
  } else if (view === "prefs") {
    let body = "";
    if (prefsTab === "models")
      body =
        entry(
          "cpu",
          "执行后端",
          state.openCodeEnabled
            ? "Pi 和 OpenCode 可选 · 在输入框上方切换"
            : "Pi 可用 · OpenCode 尚未配置",
          btn("backendHelp", "接入说明", "info", "", "outline"),
        ) +
        state.models
          .map((m) =>
            entry(
              "cpu",
              m.id,
              m.endpoint +
                " · " +
                m.context +
                " 上下文" +
                (m.vision ? " · 图片" : "") +
                (m.reasoning ? " · 思考" : ""),
              btn("probe", "测试连接", "activity", m.id, "outline") +
                (m.source === "codex"
                  ? "<small>Codex · 本机登录</small>"
                  : btn("modelForm", "", "pencil", m.id, "", "编辑") +
                    btn("unmodel", "", "trash-2", m.id, "danger", "移除")),
            ),
          )
          .join("") +
        btn("modelForm", "添加模型", "plus", "", "outline");
    if (prefsTab === "general")
      body =
        select(
          "外观",
          "theme",
          [
            { id: "auto", name: "跟随系统" },
            { id: "light", name: "浅色" },
            { id: "dark", name: "深色" },
          ],
          localStorage.theme || "auto",
        ) +
        select(
          "新会话默认预设",
          "defaultProfile",
          [...profiles],
          state.settings.defaultProfile || "standard",
        ) +
        field(
          "回答后提供本地创建和插件建议",
          "recommendations",
          state.settings.recommendations !== false,
          "check",
        ) +
        field(
          "最大推理步骤",
          "steps",
          state.settings.steps || 24,
          "number",
          'min="1" max="100"',
        ) +
        field("系统指令", "system", state.settings.system || "", "area") +
        select(
          "子会话默认模型",
          "subModel",
          [{ id: "", name: "跟随主会话" }, ...state.models],
          state.settings.subModel || "",
        ) +
        field(
          "后台命令超时（秒）",
          "timeout",
          state.settings.timeout || 600,
          "number",
        ) +
        field(
          "后台命令保留字符数",
          "outputLimit",
          state.settings.outputLimit || 64000,
          "number",
        ) +
        field(
          "显示时遮盖常见令牌格式（不更改原始记录）",
          "mask",
          !!state.settings.mask,
          "check",
        ) +
        row(
          btn("savePrefs", "保存", "", "", "primary"),
          btn("logout", "退出登录", "log-out"),
        );
    if (prefsTab === "search") {
      const search = state.settings;
      body =
        '<p class="sub">SearXNG 需要启用 JSON 输出。地址留空时使用服务的 PI_SEARCH_URL。每次访问网络前都会弹出确认。</p>' +
        field("SearXNG 请求地址", "searchUrl", search.searchUrl || "", "url") +
        field(
          "每次搜索返回结果数",
          "searchCount",
          search.searchCount || 10,
          "number",
          'min="1" max="50"',
        ) +
        field(
          "每轮最多搜索次数",
          "searchLimit",
          search.searchLimit || 5,
          "number",
          'min="1" max="50"',
        ) +
        field(
          "允许模型搜索",
          "searchEnabled",
          search.searchEnabled !== false,
          "check",
        ) +
        field(
          "允许模型获取网页正文",
          "fetchEnabled",
          search.fetchEnabled !== false,
          "check",
        ) +
        row(
          btn("saveSearch", "保存", "", "", "primary"),
          btn("resetSearch", "恢复默认"),
        );
    }
    if (prefsTab === "usage") {
      const counters = state.models.map((m) => {
        const sessions = state.sessions.filter((s) => s.model === m.id);
        return entry(
          "chart-no-axes-column",
          m.id,
          sessions.length +
            " 个会话 · " +
            sessions.reduce((n, s) => n + s.usage, 0).toLocaleString() +
            " tokens",
        );
      });
      body =
        counters.join("") +
        '<p class="sub">按会话当前模型汇总，包含工具步骤。切换模型后累计量归入新模型。</p>';
    }
    if (prefsTab === "keys")
      body =
        row(btn("resetKeys", "全部恢复默认", "rotate-ccw", "", "outline")) +
        shortcuts
          .map((item) =>
            entry(
              "keyboard",
              item.title,
              caption(item.id),
              btn("recordKey", "修改", "pencil", item.id) +
                btn("unbindKey", "", "x", item.id, "", "清除快捷键"),
            ),
          )
          .join("") +
        [
          ["发送消息", "Enter"],
          ["换行", "Shift + Enter"],
          ["执行中插入", "Ctrl + Enter"],
          ["引用文件或会话", "@"],
          ["指令与技能", "/"],
        ]
          .map(([k, v]) => entry("keyboard", k, v))
          .join("");
    html(
      "#page",
      pageHeader("设置", btn("new", "返回对话", "arrow-left")) +
        tabs(
          {
            models: "模型",
            general: "通用与 Agent",
            search: "网页搜索与获取",
            usage: "用量",
            keys: "快捷键",
          },
          prefsTab,
          "prefsTab",
        ) +
        body,
    );
  }
  $("#page").scrollTop = scroll;
  draw();
}
function filterTasks() {
  for (const el of document.querySelectorAll<HTMLElement>("#page .entry"))
    el.hidden = !el.textContent.toLowerCase().includes(query.toLowerCase());
}
function taskDialog(id: string) {
  const t: Partial<State["tasks"][number]> = byId("tasks", id) || {};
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
      [
        { id: "pi", name: "Pi" },
        ...(state.openCodeEnabled || t.backend === "opencode"
          ? [{ id: "opencode", name: "OpenCode" }]
          : []),
      ],
      id ? t.backend || "pi" : current().backend || "pi",
    ) +
    select("模型", "model", state.models, t.model || current().model) +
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
    taskFilter = t.state === "paused" ? "paused" : "on";
    await refresh();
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
    const selected = dest.value || t.targetSession || sid;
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
function runtimeCommands() {
  const session = current();
  if (!hasExtensionAccess(session)) return [];
  return state.extensions
    .filter((p) => p.running && appliesTo(p, session.profile))
    .flatMap((p) =>
      p.commands.map((c) => ({ ...c, path: "/" + p.id + "." + c.name })),
    );
}
function runtimePage() {
  const cards = (builtin: boolean) =>
    state.extensions
      .filter((p) => (p.source === "builtin") === builtin)
      .map((p) => {
        const status = p.running ? "运行中" : p.enabled ? "未运行" : "已停用";
        const tags = profiles
          .filter((x) => p.profiles.includes(x.id))
          .map((x) => x.name);
        const source =
          p.source === "bundled"
            ? "随附示例"
            : p.source === "local"
              ? "本地插件"
              : "内置";
        const details = [
          source + " · " + p.id + (builtin ? "" : " · v" + p.version),
          ...tags,
        ]
          .map((x) => "<span>" + esc(x) + "</span>")
          .join("");
        const registrations = [
          ...p.tools,
          ...p.commands.map((c) => "/" + p.id + "." + c.name),
        ];
        const actions = [
          !p.error || p.available.length
            ? btn("configureExtension", "配置", "settings-2", p.id)
            : "",
          !builtin && p.enabled && p.available.length
            ? btn("reloadExtension", "重载", "refresh-cw", p.id)
            : "",
          p.enabled
            ? btn("disableExtension", "停用", "", p.id, "outline")
            : p.available.length
              ? btn("enableExtension", "启用", "", p.id, "primary")
              : "",
        ];
        return (
          '<article class="extension" data-plugin="' +
          esc(p.id) +
          '"><div class="row wrap"><strong>' +
          esc(p.name) +
          '</strong><span class="run-state ' +
          (p.running ? "active" : "") +
          '">' +
          status +
          "</span>" +
          grow +
          row(...actions) +
          "</div><p>" +
          esc(p.description) +
          '</p><div class="ext-tags">' +
          details +
          "</div>" +
          (registrations.length
            ? '<div class="ext-tools">' +
              registrations.map((x) => "<code>" + esc(x) + "</code>").join("") +
              "</div>"
            : "") +
          (p.changed
            ? '<p class="danger">磁盘版本有变化。' +
              (p.running ? "旧版仍在运行。" : "") +
              "检查代码后再加载。</p>"
            : "") +
          (p.error ? '<p class="danger">' + esc(p.error) + "</p>" : "") +
          "</article>"
        );
      })
      .join("");
  return (
    '<section class="extensions">' +
    row(
      "<h3>本地扩展</h3>",
      grow,
      btn("scanExtensions", "重新扫描", "refresh-cw", "", "outline"),
    ) +
    "<p>把可信插件放进数据目录的 <code>extensions/&lt;插件 ID&gt;/</code>，包含 plugin.json 和 index.ts。扫描后手动启用，修改代码后扫描并重载。</p>" +
    state.extensionWarnings
      .map((w) => '<p class="danger">' + esc(w) + "</p>")
      .join("") +
    cards(false) +
    "<h3>内置工具组</h3><p>开关影响所选模式下所有会话的模型工具，从下一轮开始生效。网页管理功能和已有后台任务会保留。</p>" +
    cards(true) +
    "</section>"
  );
}
function extensionDialog(p: ExtensionInfo) {
  const modes = profiles.filter((x) => p.available.includes(x.id));
  const config = Object.entries(p.config);
  dialog(
    "配置 · " + p.name,
    "<small>选择生效的会话模式，至少保留一项。</small>" +
      modes
        .map((m) =>
          field(m.name, "mode_" + m.id, p.profiles.includes(m.id), "check"),
        )
        .join("") +
      (config.length
        ? "<small>配置会明文保存在本机，并显示给已登录设备。请勿填写密钥。</small>"
        : "") +
      config
        .map(([key, value]) =>
          field(
            key,
            "opt_" + key,
            value,
            typeof value === "boolean"
              ? "check"
              : typeof value === "number"
                ? "number"
                : "text",
            typeof value === "number" ? 'step="any" required' : "",
          ),
        )
        .join("") +
      (p.enabled && p.source !== "builtin"
        ? "<small>保存会重载插件代码。</small>"
        : ""),
    async (data) => {
      const selected = modes
        .filter((m) => data["mode_" + m.id])
        .map((m) => m.id);
      if (!selected.length) throw Error("请至少选择一个模式");
      const options = Object.fromEntries(
        config.map(([key, value]) => [
          key,
          typeof value === "number"
            ? Number(data["opt_" + key])
            : data["opt_" + key],
        ]),
      );
      await api("extension", {
        id: p.id,
        revision: p.revision,
        action: "configure",
        profiles: selected,
        config: options,
      });
      await refresh();
    },
  );
}
function pluginDialog(id: string) {
  const p: Partial<Plugin> = byId("plugins", id) || {};
  dialog(
    id ? "配置插件" : "创建你的插件",
    field("名称", "name", p.name, "text", "required") +
      select(
        "类型",
        "type",
        Object.entries(types).map(([id, name]) => ({ id, name })),
        p.type || "skill",
      ) +
      '<div id="mcp"><small>仅运行可信的本地程序。探测或启用 MCP 会执行该命令，参数中请勿填写密钥。</small>' +
      field("可执行文件", "command", p.command) +
      field("参数 · JSON 数组", "args", JSON.stringify(p.args || [])) +
      "</div>" +
      field("指令内容", "content", p.content, "area") +
      field("启用", "enabled", !!p.enabled, "check"),
    async (a) => {
      if (
        a.type === "mcp" &&
        a.enabled &&
        !confirm("允许在工作区启动 " + a.command + " 吗？")
      )
        throw Error("未启用");
      await api("plugin", {
        ...a,
        id,
        args: a.type === "mcp" ? JSON.parse(a.args) : [],
      });
      pluginFilter = "all";
      await refresh();
    },
  );
  const type = $("[name=type]");
  type.onchange = () => {
    $("#mcp").hidden = type.value !== "mcp";
    $("[name=content]").parentElement.hidden = type.value === "mcp";
  };
  type.dispatchEvent(new Event("change"));
}
function modelDialog(id: string) {
  const m: Partial<State["models"][number]> = byId("models", id) || {};
  dialog(
    id ? "编辑模型" : "添加模型",
    field("模型 ID", "id", id, "text", id ? "readonly" : "required") +
      field(
        "OpenAI 兼容地址",
        "endpoint",
        m.endpoint || "http://127.0.0.1:11434/v1",
        "url",
        "required",
      ) +
      field(
        "API 密钥 · 同地址留空保留",
        "key",
        "",
        "password",
        'autocomplete="new-password"',
      ) +
      "<small>页面录入的密钥将以明文保存在本机 SQLite。推荐通过服务端环境变量配置。</small>" +
      field(
        "上下文窗口",
        "context",
        m.context || 32768,
        "number",
        'min="2048"',
      ) +
      field("支持图片", "vision", m.vision, "check") +
      field("支持思考", "reasoning", m.reasoning, "check"),
    async (a) => {
      await api("model", a);
      await refresh();
    },
  );
}
function closeDrawer() {
  if (
    editFile &&
    $("#editor") &&
    $("#editor").value !== editFile.original &&
    !confirm("放弃未保存的修改？")
  )
    return false;
  editFile = null;
  releasePreview();
  tab = "";
  $("#drawer").hidden = true;
  detachTerminal();
  return true;
}
async function showFiles(path = ".") {
  const records: import("../shared/types.ts").FileItem[] = await api("files", {
    space,
    path,
  });
  folder = path;
  editFile = null;
  html(
    "#tools",
    row(
      btn("filesUp", "", "arrow-up", path, "", "上一级"),
      '<span class="grow clip">' + esc(path) + "</span>",
      btn("newFile", "", "file-plus", "", "", "新建文件"),
      btn("newDir", "", "folder-plus", "", "", "新建目录"),
      btn("fileSearch", "", "search", "", "", "搜索内容"),
    ) +
      records
        .map(
          (x) =>
            '<button class="file" data-act="' +
            (x.dir ? "openDir" : "openFile") +
            '" data-id="' +
            esc(x.path) +
            '">' +
            icon(x.dir ? "folder" : "file-text") +
            '<span class="clip">' +
            esc(x.name) +
            "</span>" +
            grow +
            '<span class="hover" data-act="fileMenu" data-id="' +
            esc(x.path) +
            '">' +
            icon("ellipsis") +
            "</span></button>",
        )
        .join("") +
      (!records.length ? empty("空目录", "folder") : ""),
  );
  draw();
}
let previewUrl = "";
function releasePreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = "";
}
async function openFile(path: string) {
  releasePreview();
  const ext = path.split(".").pop().toLowerCase();
  const image = ["png", "jpg", "jpeg", "webp", "gif"].includes(ext);
  const binary = image || ["pdf", "docx", "pptx", "xlsx"].includes(ext);
  const result = await api(binary ? "image" : "read", { space, path });
  editFile = binary ? null : { path, original: result.text };
  html(
    "#tools",
    row(
      btn("backFiles", "", "arrow-left", "", "", "返回"),
      '<span class="grow clip">' + esc(path) + "</span>",
      btn("downloadFile", "", "download", path, "", "下载"),
      ext !== "pdf" ? btn("fileRef", "", "at-sign", path, "", "引用") : "",
      ["md", "markdown", "html", "htm"].includes(ext)
        ? btn("preview", "", "eye", path, "", "预览")
        : "",
      binary ? "" : btn("saveFile", "保存", "save", "", "outline"),
    ) +
      (image
        ? '<img alt="预览" src="data:image/' +
          ext +
          ";base64," +
          result.data +
          '">'
        : binary
          ? '<div id="doc"></div>'
          : '<textarea class="mono" id="editor" spellcheck="false"></textarea><section class="markdown preview" id="preview" hidden></section>'),
  );
  if (!binary) $("#editor").value = result.text;
  else if (ext === "pdf") {
    previewUrl = URL.createObjectURL(
      new Blob([bytes(result.data)], { type: "application/pdf" }),
    );
    const frame = document.createElement("iframe");
    frame.src = previewUrl;
    frame.title = "PDF";
    $("#doc").append(frame);
  } else if (!image) $("#doc").append(office(result.data, ext));
  draw();
}
let terminalEpoch = 0;
function detachTerminal() {
  ++terminalEpoch;
  const old = socket;
  socket = null;
  old?.close();
  resize?.disconnect();
  term?.dispose();
  term = null;
  html("#term", "");
}
async function terminal(op = "", id = "", extra: Record<string, string> = {}) {
  detachTerminal();
  const epoch = terminalEpoch;
  const key = "terminal:" + space;
  const data: {
    selected: string;
    rows: { name: string; id: string }[];
    shells: string[];
  } = await api("terminals", { space, op, id, ...extra });
  if (tab !== "terminal" || epoch !== terminalEpoch) return;
  if (!data.rows.length && !op) return terminal("create");
  const item =
    data.rows.find((x) => x.id === (data.selected || sessionStorage[key])) ||
    data.rows[0];
  sessionStorage[key] = item?.id || "";
  html(
    "#term",
    '<div id="termBar">' +
      (item
        ? '<select id="termSelect" aria-label="切换终端">' +
          data.rows
            .map(
              (r) =>
                '<option value="' +
                esc(r.id) +
                '" ' +
                (r === item ? "selected" : "") +
                ">" +
                esc(r.name) +
                "</option>",
            )
            .join("") +
          "</select>"
        : "") +
      '<select id="shellSelect" aria-label="选择 Shell">' +
      data.shells
        .map((shell) => "<option>" + esc(shell) + "</option>")
        .join("") +
      "</select>" +
      btn("newTerminal", "", "plus", "", "", "新建终端") +
      (item
        ? btn("renameTerminal", "", "pencil", item.id, "", "重命名") +
          btn("reconnectTerminal", "", "refresh-cw", "", "", "重新连接") +
          btn("endTerminal", "", "trash-2", item.id, "", "结束终端")
        : "") +
      '</div><div id="termStatus"></div><div id="screen"></div>',
  );
  draw();
  if (!item) {
    $("#termStatus").textContent = "终端已结束，点击 + 新建终端";
    return;
  }
  $("#termSelect").onchange = guard(async (e) => {
    sessionStorage[key] = (e.target as HTMLSelectElement).value;
    await terminal();
  });
  term = new Terminal({
    fontSize: 13,
    fontFamily: "Consolas, monospace",
    cursorBlink: true,
    theme: { background: "#17191e" },
  });
  fit = new FitAddon();
  term.loadAddon(fit);
  term.open($("#screen"));
  const ws = (socket = new WebSocket(
    (location.protocol === "https:" ? "wss:" : "ws:") +
      "//" +
      location.host +
      "/terminal?space=" +
      encodeURIComponent(space) +
      "&id=" +
      item.id,
  ));
  const send = (value: object) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(value));
  };
  term.onData((data) => send({ data }));
  term.onResize(({ cols, rows }) => send({ cols, rows }));
  ws.onmessage = (e) => {
    if (ws !== socket) return;
    const msg = JSON.parse(e.data);
    if ("control" in msg) {
      term.options.disableStdin = !msg.control;
      html(
        "#termStatus",
        msg.control ? "" : "此页面当前只读 " + btn("takeTerminal", "接管输入"),
      );
      fit.fit();
      if (msg.control) {
        send({ cols: term.cols, rows: term.rows });
        term.focus();
      }
    }
    if (msg.data) term.write(msg.data);
  };
  ws.onclose = () => {
    if (ws === socket)
      html("#termStatus", "终端已断开 " + btn("reconnectTerminal", "重新连接"));
  };
  resize = new ResizeObserver(() => {
    if (ws === socket && tab === "terminal") fit.fit();
  });
  resize.observe($("#screen"));
}
let jobsVersion = 0;
let unboundJobs = false;
const jobsOwner = () => (unboundJobs ? "" : sid);
const jobStatus = {
  running: "运行中",
  stopping: "正在停止",
  completed: "已完成",
  killed: "已取消",
  failed: "已失败",
};
async function renderJobs(): Promise<void> {
  const version = ++jobsVersion;
  const owner = jobsOwner();
  const jobs: (import("../shared/types.ts").JobInfo & { output: string })[] =
    await api("jobs", { space, sid: owner });
  if (owner !== jobsOwner()) return;
  if (jobsVersion !== version || tab !== "jobs" || !$("#jobRows")) return;
  const root = $("#jobRows");
  for (const row of root.querySelectorAll("details"))
    if (!jobs.some((j) => row.id === "job-" + j.id)) row.remove();
  if (!jobs.length) return void html(root, empty("没有后台任务"));
  root.querySelector(".zero")?.remove();
  for (const j of jobs.reverse()) {
    let node = document.getElementById("job-" + j.id) as HTMLDetailsElement;
    if (!node) {
      node = document.createElement("details");
      node.id = "job-" + j.id;
      node.open = true;
      html(
        node,
        "<summary></summary><small></small><pre></pre>" +
          row(
            btn("copyJob", "复制", "copy", j.id),
            btn("expandJob", "展开", "chevrons-down", j.id),
            btn("kill", "停止", "square", j.id),
          ),
      );
      root.prepend(node);
      draw();
    }
    node.querySelector("summary").textContent =
      mask(j.label) +
      " · " +
      jobStatus[j.status] +
      (j.code === null ? "" : " · 退出 " + j.code);
    node.querySelector("small").textContent =
      (j.kind === "pwsh" ? "PowerShell" : "Bash") +
      " · " +
      time(j.started) +
      (j.ended
        ? " · " + ((j.ended - j.started) / 1000).toFixed(1) + " 秒"
        : "") +
      (j.signal ? " · " + j.signal : "") +
      (j.reason ? " · " + j.reason : "") +
      (j.dropped ? " · 较早的 " + j.dropped + " 个字符已丢弃" : "");
    const pre = node.querySelector("pre");
    const atEnd = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
    const lines = j.output.split("\n");
    const expand = node.querySelector<HTMLButtonElement>(
      "[data-act=expandJob]",
    );
    const expanded = node.dataset.expanded === "true";
    expand.hidden = lines.length <= 16;
    expand.querySelector("span").textContent = expanded
      ? "收起"
      : "展开其余 " + Math.max(0, lines.length - 16) + " 行";
    pre.textContent = mask(
      (expanded ? j.output : lines.slice(-16).join("\n")) || "（无输出）",
    );
    if (atEnd) pre.scrollTop = pre.scrollHeight;
    node.querySelector<HTMLButtonElement>("[data-act=kill]").hidden =
      j.status !== "running";
  }
}
async function panel(name: string) {
  if (
    editFile &&
    $("#editor") &&
    $("#editor").value !== editFile.original &&
    !confirm("放弃未保存的修改？")
  )
    return;
  editFile = null;
  tab = name;
  $("#drawer").hidden = false;
  html(
    "#tabs",
    Object.entries({
      files: "文件",
      activity: "会话",
      changes: "变更",
      terminal: "终端",
      jobs: "任务",
      outline: "大纲",
      browser: "浏览器",
    })
      .map(([k, t]) => btn("panel", t, "", k, k === tab ? "selected" : ""))
      .join("") +
      grow +
      btn("drawer", "", "x", "", "", "关闭"),
  );
  $("#term").hidden = tab !== "terminal";
  $("#tools").hidden = tab === "terminal";
  html("#tools", "");
  draw();
  if (tab === "terminal") return terminal();
  if (tab === "activity") return activityPanel();
  if (tab === "files") return showFiles(folder);
  if (tab === "browser") {
    html(
      "#tools",
      row(
        '<input id="url" placeholder="https://">',
        btn("browse", "打开", "globe"),
      ) +
        '<p class="sub">仅支持允许嵌入的 HTTPS 页面。网页在沙盒内打开，不共享工作区权限。</p><iframe id="browser" sandbox="allow-scripts" referrerpolicy="no-referrer" title="网页"></iframe>',
    );
  }
  if (tab === "changes") {
    html(
      "#tools",
      row(
        btn("git", "Git 状态", "git-branch", "status"),
        btn("git", "差异", "", "diff"),
        btn("git", "历史", "", "log"),
      ) +
        '<div id="git"></div>' +
        (current().gitChanges?.length
          ? '<h3>最近一次执行期间的 Git 变化</h3><p class="sub">包括其他进程同时改动的文件。这里仅展示路径状态。</p>' +
            current()
              .gitChanges.map((c) =>
                row(
                  '<span class="sub">' +
                    {
                      added: "新增",
                      modified: "修改",
                      deleted: "删除",
                      clean: "已恢复干净",
                    }[c.status] +
                    "</span>",
                  c.status === "deleted"
                    ? '<span class="clip">' + esc(c.path) + "</span>"
                    : btn("openFile", c.path, "file", c.path),
                ),
              )
              .join("") +
            "<hr>"
          : "") +
        "<h3>工具写入记录</h3>" +
        ([...changes]
          .reverse()
          .map(
            (c) =>
              "<details open><summary>" +
              esc(c.path) +
              " · " +
              time(c.time) +
              "</summary>" +
              textBlock(c.patch) +
              (c.undone
                ? "已撤销"
                : btn("undo", "撤销本次修改", "undo-2", c.id, "outline")) +
              "</details>",
          )
          .join("") || empty("本会话暂无文件修改", "file-diff")),
    );
  }
  if (tab === "jobs") {
    if (!sid) unboundJobs = false;
    html(
      "#tools",
      row(
        sid
          ? btn(
              "jobsScope",
              unboundJobs ? "返回本会话" : "查看未绑定任务",
              "list-filter",
            )
          : "",
        btn("job", "运行命令", "play"),
        btn("panel", "刷新", "refresh-cw", "jobs"),
      ) +
        '<p class="sub">' +
        (jobsOwner() ? "当前会话" : "工作区内未绑定会话的手动任务") +
        '</p><div id="jobRows"></div>',
    );
    await renderJobs();
  }
  if (tab === "outline")
    html(
      "#tools",
      row(btn("todo", "清单", "list-checks"), btn("goal", "目标", "target")) +
        messages
          .map((m, i) =>
            m.role === "user"
              ? btn("jump", textOf(m).slice(0, 70), "message-circle", i, "file")
              : "",
          )
          .join("") +
        "<hr>" +
        state.sessions
          .filter((x) => x.parent === sid)
          .map((s) => btn("session", s.title, "bot", s.id, "file"))
          .join(""),
    );
  draw();
}
function resizeInput() {
  promptBox.style.height = "auto";
  promptBox.style.height = Math.min(210, promptBox.scrollHeight) + "px";
  updateSend();
}
function renderFiles() {
  html(
    "#attachments",
    files
      .map((f, i) => btn("drop", f.name, "x", i, "chip", "移除 " + f.name))
      .join(""),
  );
  updateSend();
}
async function attach(input: FileList) {
  for (const f of input) {
    if (f.size > 5 * 1024 * 1024 || files.length >= 6) {
      toast("最多 6 个附件，单个不超过 5 MB");
      continue;
    }
    if (/^image\/(jpeg|png|webp|gif)$/.test(f.type)) {
      const data = await new Promise<string>((ok, fail) => {
        const reader = new FileReader();
        reader.onload = () => ok(String(reader.result).split(",")[1]);
        reader.onerror = fail;
        reader.readAsDataURL(f);
      });
      files.push({
        name: f.name,
        image: { type: "image", mimeType: f.type, data },
      });
    } else {
      if (/\.(docx|xlsx|pptx)$/i.test(f.name)) {
        const data = await new Promise<string>((ok, fail) => {
          const r = new FileReader();
          r.onload = () => ok(String(r.result).split(",")[1]);
          r.onerror = fail;
          r.readAsDataURL(f);
        });
        files.push({ name: f.name, text: officeText(data, f.name) });
        continue;
      }
      const text = await f.text();
      if (text.includes("\0") || text.length > 60000) {
        toast("仅支持图片与不超过 6 万字符的文本");
        continue;
      }
      files.push({ name: f.name, text });
    }
  }
  renderFiles();
}
function officeText(data: string, name: string) {
  const doc = office(data, name.split(".").pop().toLowerCase());
  return [...doc.querySelectorAll("h3,p,tr")]
    .map((n) =>
      n.tagName === "TR"
        ? [...n.children].map((c) => c.textContent).join("\t")
        : n.textContent,
    )
    .join("\n")
    .slice(0, 60000);
}
async function reference(kind: string, id: string) {
  if (kind === "chat") {
    const h: History = await api("history", { id });
    files.push({
      name: h.session.title,
      text: h.messages
        .map((m) => m.role + " " + textOf(m))
        .join("\n")
        .slice(-28000),
    });
  } else if (/\.(docx|xlsx|pptx)$/i.test(id)) {
    const { data } = await api("image", { space, path: id });
    files.push({ name: id, text: officeText(data, id) });
  } else if (/\.(png|jpg|jpeg|webp|gif)$/i.test(id)) {
    const { data } = await api("image", { space, path: id });
    files.push({
      name: id,
      image: {
        type: "image",
        mimeType:
          "image/" + id.split(".").pop().toLowerCase().replace(/^jpg$/, "jpeg"),
        data,
      },
    });
  } else
    files.push({
      name: id,
      text: (await api("read", { space, path: id })).text.slice(0, 60000),
    });
  promptBox.value = promptBox.value.replace(/@[^\s@]*$/, "");
  renderFiles();
  promptBox.focus();
}
const commands = [
  ["model", "/model  选择模型", "cpu"],
  ["sessionFeedback", "/feedback  会话反馈", "message-square"],
  ["permission", "/permission  权限", "shield"],
  ["agents", "/team  子会话与工作流", "network"],
  ["goal", "/goal  设定目标", "target"],
  ["todo", "/todo  待办清单", "list-checks"],
  ["compact", "/compact  压缩上下文", "archive"],
  ["plan", "/plan  切换计划模式", "map"],
  ["preset", "/agent  切换角色", "bot"],
  ["export", "/export  导出会话", "download"],
  ["new", "/new  新建会话", "plus"],
];
async function suggestions() {
  const text = promptBox.value;
  if (/^\/[^\s]*$/.test(text)) {
    const skills: string[] = await api("skills", { space });
    if (promptBox.value !== text) return;
    menu(
      promptBox,
      [
        ...commands,
        ...runtimeCommands().map((c) => [
          "extensionCommand",
          c.path + "  " + c.title,
          "blocks",
          c.path,
        ]),
        ...skills.map((name) => ["localSkill", "/" + name, "book-open", name]),
        ...state.plugins
          .filter((p) => p.type === "skill" && p.enabled)
          .map((p) => ["skill", "/" + p.name, "sparkles", p.id]),
      ].filter((a) => a[1].includes(text)),
    );
  } else if (/@[^\s@]*$/.test(text)) {
    const q = text.slice(text.lastIndexOf("@") + 1).toLowerCase();
    const options: string[] = await api("find", {
      space,
      pattern: "**/*",
      filename: q,
    });
    if (promptBox.value !== text) return;
    menu(promptBox, [
      ...state.sessions
        .filter(
          (s) =>
            s.id !== sid &&
            s.space === space &&
            s.title.toLowerCase().includes(q),
        )
        .slice(0, 4)
        .map((s) => ["chatRef", s.title, "messages-square", s.id]),
      ...options
        .filter((p) => p.toLowerCase().includes(q))
        .slice(0, 40)
        .map((p) => ["fileRef", p, "file", p]),
    ]);
  } else pop.hidden = true;
}
let sending = false;
async function send(steer = false): Promise<unknown> {
  if (sending) return;
  const raw = promptBox.value.trim();
  if (!raw && !files.length) {
    if (hasRun()) await api("stop", { id: sid });
    return;
  }
  if (/^\/plan (on|off)$/.test(raw)) {
    await update({ mode: raw.endsWith("on") ? "plan" : "normal" });
    promptBox.value = "";
    pop.hidden = true;
    resizeInput();
    return;
  }
  if (runtimeCommands().some((c) => c.path === raw)) {
    pop.hidden = true;
    return action("extensionCommand", raw, promptBox);
  }
  const command = commands.find((c) => c[1].split(" ")[0] === raw);
  if (command) {
    promptBox.value = "";
    pop.hidden = true;
    resizeInput();
    return action(command[0], "", promptBox);
  }
  const images = files.filter((f) => f.image).map((f) => f.image);
  if (images.length && !byId("models", current().model).vision)
    throw Error("请选择支持图片的模型");
  const text = [
    raw || "请分析所附内容",
    ...files
      .filter((f) => !f.image)
      .map((f) => "附件 " + f.name + "\n" + f.text),
  ].join("\n\n");
  sending = true;
  try {
    if (!sid) {
      const session = await api("new", { ...draft, space });
      sid = session.id;
      if (tab === "jobs") await panel("jobs");
      localStorage.sid = sid;
      state.sessions.unshift(session);
      renderSidebar();
    }
    await api("prompt", {
      id: sid,
      text,
      images,
      steer,
      requestId: crypto.randomUUID(),
    });
    promptBox.value = "";
    files = [];
    renderFiles();
    resizeInput();
    sessionStorage.removeItem("draft:" + sid);
    sessionStorage.removeItem("draft:");
    sticky = true;
    pop.hidden = true;
    await refresh();
  } finally {
    sending = false;
  }
}
async function searchSessions() {
  dialog(
    "搜索全部会话",
    '<input id="searchBox" placeholder="搜索标题或消息" autofocus><div id="results"></div>',
  );
  const box = $("#searchBox");
  box.oninput = guard(async () => {
    const q = box.value.trim(),
      ids = q ? await api("search", { q }) : [];
    if (q !== box.value.trim()) return;
    html(
      "#results",
      state.sessions
        .filter(
          (s) =>
            !q ||
            ids.includes(s.id) ||
            s.title.toLowerCase().includes(q.toLowerCase()),
        )
        .slice(0, 80)
        .map((s) =>
          entry(
            "message-square",
            s.title,
            spaceOf(s.space).name + " · " + time(s.updated),
            btn("session", "打开", "", s.id),
          ),
        )
        .join("") || empty("未找到会话", "search"),
    );
    draw();
  });
  box.dispatchEvent(new Event("input"));
}
function exportChat(id: string) {
  return api("history", { id }).then((h: History) =>
    download(
      "pi-" + id + ".md",
      "# " +
        h.session.title +
        "\n\n" +
        h.messages
          .map(
            (m) =>
              "## " +
              m.role +
              "\n\n" +
              textOf(m) +
              content(m)
                .filter((c) => c.type === "toolCall")
                .map((c) => "\n" + JSON.stringify(c))
                .join(""),
          )
          .join("\n\n"),
    ),
  );
}
let boardFilter = "all";
let boardMarkup = "";
function renderBoard() {
  const list = $("#teamRows");
  if (!list || !modal.open) return;
  const root = byId("sessions", sid);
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

function showBoard() {
  boardMarkup = "";
  dialog(
    "共享任务板",
    row(
      btn("boardItem", "添加任务", "plus", "", "primary"),
      btn("child", "新增成员", "user-plus"),
      btn("toggleTeam", "关闭团队协作"),
    ) +
      '<p class="teamHint">指派后需另行通知成员。写入范围用于提示冲突。</p><div id="teamRows" data-root="' +
      esc(sid) +
      '"></div>',
  );
  renderBoard();
}

async function boardAction(act: string, key: string) {
  const root = byId("sessions", sid);
  if (!root?.team) throw Error("请先开启团队协作");
  const board = boardItems(root).filter((t) => t.status !== "deleted");
  const [id, revision] = key.split("/");
  const item = board.find((t) => t.id === id);
  if (id && item?.revision !== Number(revision))
    throw Error("任务已改变，请重新打开");
  const back = async () => {
    await refresh();
    if (sid === root.id && byId("sessions", sid)?.team) showBoard();
    else modal.close();
  };
  if (act === "boardItem") {
    const choices = board.filter((t) => t.id !== id);
    const dependencies = choices
      .map((t) =>
        field(t.title, "dep-" + t.id, item?.blockedBy.includes(t.id), "check"),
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
        (item ? btn("boardReload", "重新读取最新版本", "refresh-cw", id) : ""),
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
    const members = state.sessions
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

async function action(
  act: string,
  id = "",
  el?: HTMLElement,
): Promise<unknown> {
  const s = current();
  if (
    [
      "model",
      "sessionFeedback",
      "permission",
      "goal",
      "todo",
      "compact",
      "plan",
      "preset",
      "export",
      "new",
      "skill",
      "agents",
      "localSkill",
      "extensionCommand",
    ].includes(act) &&
    /^\/[^\s]*$/.test(promptBox.value)
  ) {
    promptBox.value = "";
    resizeInput();
  }
  if (act === "close") {
    modal.close();
    return;
  }
  if (act === "sidebar") {
    $("#app").classList.toggle("fold");
    return;
  }
  if (act === "new") {
    if (!closeDrawer()) return;
    return openSession("", id || space);
  }
  if (act === "session") {
    modal.close();
    return openSession(id);
  }
  if (act === "refresh") return refresh();
  if (act === "search") return searchSessions();
  if (act === "filter")
    return menu(el, [
      ["filterSet", "当前会话", "messages-square", "current"],
      ["filterSet", "仅置顶", "pin", "pin"],
      ["filterSet", "已归档", "archive", "archived"],
    ]);
  if (act === "filterSet") {
    filter = id;
    renderSidebar();
    draw();
    return;
  }
  if (act === "workspace") {
    if (space !== id) {
      folder = ".";
      if (!closeDrawer()) return;
      return openSession("", id);
    }
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.add(id);
    renderSidebar();
    draw();
    return;
  }
  if (act === "workspaceMenu")
    return menu(el, [
      ["new", "新会话", "plus", id],
      ["space", "重命名", "pencil", id],
      ["unspace", "移除工作区", "folder-minus", id],
    ]);
  if (act === "browseSpace") {
    const dirs: import("../shared/types.ts").FileItem[] = await api("files", {
      space: "default",
      path: id || ".",
    });
    if (!$("#picker")) return;
    $("[name=path]").value = id || ".";
    if (
      !$("[name=name]").value ||
      $("[name=name]").dataset.suggested === $("[name=name]").value
    ) {
      const name = id && id !== "." ? id.split("/").at(-1) : "";
      $("[name=name]").value = name;
      $("[name=name]").dataset.suggested = name;
    }
    html(
      "#picker",
      (id && id !== "."
        ? btn(
            "browseSpace",
            "上级目录",
            "arrow-up",
            id.split("/").slice(0, -1).join("/") || ".",
          )
        : "") +
        dirs
          .filter((d) => d.dir)
          .map((d) => btn("browseSpace", d.name, "folder", d.path))
          .join(""),
    );
    draw();
    return;
  }
  if (act === "space") {
    const w: Partial<State["spaces"][number]> = byId("spaces", id) || {};
    return dialog(
      id ? "重命名工作区" : "添加工作区",
      field("名称", "name", w.name, "text", "required") +
        field(
          "相对 PI_WORKSPACE 的目录",
          "path",
          w.path,
          "text",
          id ? "readonly" : "required",
        ) +
        (!id
          ? btn("browseSpace", "浏览目录", "folder-open", ".", "outline") +
            '<div id="picker"></div>' +
            field("目录不存在时创建", "create", true, "check")
          : ""),
      async (a) => {
        const next = await api("space", { ...a, id });
        await refresh();
        folder = ".";
        await openSession("", next.id);
      },
    );
  }
  if (act === "unspace" && confirm("从列表移除？磁盘文件会保留。")) {
    await api("unspace", { id });
    await refresh();
    return openSession("", "default");
  }
  if (act === "sessionMenu") {
    const item = byId("sessions", id);
    return menu(el, [
      ["rename", "重命名", "pencil", id],
      ["pin", item.pin ? "取消置顶" : "置顶", "pin", id],
      ["fork", "分支会话", "git-fork", id],
      ["export", "导出 Markdown", "download", id],
      ["log", "下载会话日志", "file-json", id],
      ...(sid === id
        ? [["sessionFeedback", "会话反馈", "message-square", id]]
        : []),
      ["archive", item.archived ? "取消归档" : "归档", "archive", id],
      null,
      ["remove", "删除会话", "trash-2", id, "danger"],
    ]);
  }
  if (act === "rename")
    return ask("重命名会话", "标题", byId("sessions", id).title, (title) =>
      update({ title }, id),
    );
  if (act === "pin") return update({ pin: !byId("sessions", id).pin }, id);
  if (act === "archive")
    return update({ archived: !byId("sessions", id).archived }, id);
  if (act === "remove" && confirm("永久删除此次会话及对应的撤销记录？")) {
    const active = id === sid;
    await api("remove", { id });
    await refresh();
    if (active) await openSession("");
    return;
  }
  if (act === "branch" || act === "fork") {
    const copy = await api("fork", {
      id: act === "fork" ? id : sid,
      until: act === "branch" ? Number(id) + 1 : undefined,
    });
    await refresh();
    return openSession(copy.id);
  }
  if (act === "log") {
    const data = await api("history", { id });
    download("pi-" + id + ".json", JSON.stringify(data, null, 2));
    return;
  }
  if (act === "sessionFeedback") {
    if (!sid) throw Error("请先发送消息");
    return dialog(
      "会话反馈 · 仅保存在本机",
      field("意见", "detail", s.sessionFeedback || "", "area"),
      async (a) => {
        await update({ sessionFeedback: a.detail });
        toast("已保存反馈");
      },
    );
  }
  if (act === "rateGood" || act === "rateBad") {
    const rating = act === "rateGood" ? "good" : "bad";
    const save = async (detail: string) => {
      await api("feedback", {
        id: sid,
        index: Number(id),
        rating: s.feedback?.[+id]?.rating === rating ? "clear" : rating,
        detail,
      });
      await refresh();
      renderThread();
    };
    if (rating === "good" || s.feedback?.[+id]?.rating === "bad")
      await save("");
    else
      dialog(
        "反馈 · 仅保存在本机",
        field("问题详情", "detail", "", "area"),
        (a) => save(a.detail),
      );
    return;
  }
  if (act === "copy" || act === "copyCode") {
    await navigator.clipboard.writeText(
      act === "copy" ? textOf(messages[+id]) : el.parentElement.innerText,
    );
    toast("已复制");
    return;
  }
  if (act === "quote") {
    const quote = textOf(messages[+id]);
    files.push({
      name: "消息 · " + quote.slice(0, 20),
      text: quote.slice(0, 28000),
    });
    renderFiles();
    promptBox.focus();
    return;
  }
  if (act === "preview") {
    const editor = $("#editor"),
      preview = $("#preview");
    editor.hidden = !editor.hidden;
    preview.hidden = !editor.hidden;
    if (editor.hidden)
      html(
        preview,
        /\.html?$/i.test(id)
          ? DOMPurify.sanitize(editor.value, {
              USE_PROFILES: { html: true },
              ALLOW_DATA_ATTR: false,
              FORBID_TAGS: [
                "style",
                "input",
                "form",
                "button",
                "img",
                "video",
                "audio",
              ],
              FORBID_ATTR: ["id", "name", "class", "style"],
            })
          : md(editor.value),
      );
    return;
  }
  if (act === "present") {
    await panel("files");
    return openFile(id);
  }
  if (act === "downloadFile") {
    const result = await api("image", { space, path: id });
    const link = document.createElement("a");
    link.download = id.split("/").pop();
    link.href = URL.createObjectURL(new Blob([bytes(result.data)]));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    return;
  }
  if (act === "browse") {
    const url = new URL(($("#url") as HTMLInputElement).value);
    if (url.protocol !== "https:" || url.username || url.password)
      throw Error("请输入 HTTPS 地址");
    ($("#browser") as HTMLIFrameElement).src = url.href;
    return;
  }
  if (act === "saveReply") {
    const original = textOf(messages[+id]);
    return ask(
      "保存回复",
      "工作区内新文件路径",
      "reply-" + (+id + 1) + ".md",
      async (path) => {
        await api("save", { space, path, original: null, text: original });
        await panel("files");
        if (tab === "files") await openFile(path);
      },
    );
  }
  if (act === "viewPlan")
    return dialog(
      "计划预览",
      '<div class="markdown preview">' +
        md(mask(textOf(messages[+id]))) +
        "</div>" +
        row(
          btn("saveReply", "保存计划", "file-down", id),
          btn("executePlan", "确认并执行", "play", id, "primary"),
        ),
    );
  if (act === "executePlan") {
    if (hasRun() || s.mode !== "plan" || +id !== messages.length - 1)
      throw Error("请先确认最新计划");
    const target = sid;
    const permission = s.permission === "full" ? "ask" : s.permission;
    if (
      !confirm(
        "切换到标准模式，开始执行这份计划？" +
          (permission === "ask" ? "每次写入都将请求确认。" : ""),
      )
    )
      return;
    modal.close();
    await update({ mode: "normal", permission }, target);
    await api("prompt", {
      id: target,
      text: "请执行上面确认的计划，逐步验证结果。",
      requestId: crypto.randomUUID(),
    });
    return;
  }
  if (act === "export") {
    if (id || sid) return exportChat(id || sid);
    throw Error("请先发送消息");
  }
  if (act === "rewrite" || act === "retry") {
    let index = +id;
    while (index > 0 && messages[index]?.role !== "user") index--;
    if (!confirm("回退到这条消息？之后的消息将被移除，磁盘改动不会撤销。"))
      return;
    const msg = messages[index];
    await api("truncate", { id: sid, index });
    await loadHistory();
    promptBox.value = textOf(msg);
    files = content(msg)
      .filter((c) => c.type === "image")
      .map((image) => ({ name: "图片", image }));
    renderFiles();
    resizeInput();
    promptBox.focus();
    if (act === "retry") await send();
    return;
  }
  if (act === "traceTurns" || act === "traceCalls" || act === "traceScale") {
    if (act === "traceTurns") expandedTurns = !expandedTurns;
    if (act === "traceCalls") expandedCalls = !expandedCalls;
    if (act === "traceScale") scaled = !scaled;
    return tracePanel();
  }
  if (act === "traceRow") {
    if (traceQuery) {
      traceQuery = "";
      tracePanel();
    }
    const node = document.getElementById("trace-" + id) as HTMLDetailsElement;
    if (node) {
      node.open = true;
      node.parentElement.setAttribute("open", "");
      node.scrollIntoView({ block: "center" });
    }
    return;
  }
  if (act === "trace") {
    trace = !trace;
    selectors();
    renderThread();
    return;
  }
  if (act === "send") return send();
  if (act === "approve" || act === "reject") {
    await api("answer", {
      id,
      ok: act === "approve",
      answer: $("#answer")?.value,
    });
    return refresh();
  }
  if (act === "add")
    return menu(el, [
      ["upload", "上传图片或文本", "paperclip"],
      ["ref", "引用文件或对话", "at-sign"],
      ["commands", "指令与技能", "slash"],
    ]);
  if (act === "upload") return $("#upload").click();
  if (act === "ref" || act === "commands") {
    promptBox.value += act === "ref" ? "@" : "/";
    promptBox.focus();
    return suggestions();
  }
  if (act === "fileRef" || act === "chatRef")
    return reference(act === "fileRef" ? "file" : "chat", id);
  if (act === "drop") {
    files.splice(+id, 1);
    renderFiles();
    return;
  }
  if (act === "skill") {
    const p = byId("plugins", id);
    promptBox.value = p.content + "\n";
    resizeInput();
    promptBox.focus();
    return;
  }
  if (act === "localSkill") {
    const file = await api("read", {
      space,
      path: ".agents/skills/" + id + "/SKILL.md",
    });
    promptBox.value = file.text + "\n";
    resizeInput();
    promptBox.focus();
    return;
  }
  if (act === "agents") {
    if (s.parent) return openSession(s.parent);
    const children = state.sessions.filter((x) => x.parent === sid);
    return dialog(
      "子会话与工作流",
      row(
        btn(
          "team",
          s.team ? "共享任务板" : "开启团队协作",
          "users",
          "",
          "outline",
        ),
        btn("child", "新建只读子会话", "bot", "", "outline"),
        btn("workflow", "运行工作流", "network", "", "outline"),
      ) +
        children
          .map((c) =>
            entry(
              "bot",
              c.agentName ? c.agentName + " · " + c.title : c.title,
              statuses[c.status] + " · " + c.model,
              btn("session", "打开", "", c.id) +
                (c.status === "running"
                  ? btn("stopChild", "停止", "square", c.id)
                  : ""),
            ),
          )
          .join(""),
    );
  }
  if (act === "stopChild") {
    if (byId("sessions", id)?.parent !== sid) return;
    await api("stop", { id });
    modal.close();
    await refresh();
    return;
  }
  if (act === "team" || act === "toggleTeam") {
    if (!sid) {
      const session = await api("new", { ...draft, title: "团队协作", space });
      await openSession(session.id);
    }
    if (act === "toggleTeam") {
      const id = sid;
      return dialog(
        "关闭团队协作？",
        "<p>共享任务会保留。关闭后，成员无法继续读写任务板，已在运行的子会话会继续执行。</p>",
        () => update({ team: false }, id),
        "确认关闭",
      );
    }
    if (!current().team) await update({ team: true });
    if (!current().team) return modal.close();
    boardFilter = "all";
    return showBoard();
  }
  if (act === "teamFilter") {
    boardFilter = id;
    return renderBoard();
  }
  if (act === "boardReload") {
    await refresh();
    const item = boardItems(byId("sessions", sid)).find(
      (t) => t.id === id && t.status !== "deleted",
    );
    if (!item) return showBoard();
    return boardAction("boardItem", item.id + "/" + item.revision);
  }
  if (act === "boardItem" || act.startsWith("board-"))
    return boardAction(act, id);
  if (act === "child" || act === "workflow") {
    const single = act === "child";
    return dialog(
      single ? "新建只读子会话" : "运行工作流",
      (single
        ? select("模型", "model", state.models, s.model) +
          field("带入当前会话历史", "fork", false, "check")
        : "<p>每一步由独立的只读 Agent 执行，结果传入下一步。最多 6 步。</p>") +
        field(single ? "任务" : "每行一步", "text", "", "area", "required"),
      async (a) => {
        if (!sid) {
          const created = await api("new", {
            ...draft,
            space,
            title: single ? "任务组" : "工作流",
          });
          await openSession(created.id);
        }
        if (single) {
          const child = await api("child", { id: sid, ...a });
          await openSession(child.id);
        } else {
          await api("workflow", {
            id: sid,
            steps: a.text
              .split("\n")
              .map((x: string) => x.trim())
              .filter(Boolean),
          });
          await refresh();
        }
      },
      "开始",
    );
  }
  if (act === "chooseSpace")
    return menu(
      el,
      state.spaces.map((w) => ["new", w.name, "folder", w.id]),
    );
  if (act === "backend")
    return menu(el, [
      ["setBackend", "Pi", s.backend !== "opencode" ? "check" : "cpu", "pi"],
      state.openCodeEnabled
        ? [
            "setBackend",
            "OpenCode",
            s.backend === "opencode" ? "check" : "cpu",
            "opencode",
          ]
        : ["backendHelp", "OpenCode · 如何启用", "info"],
      ...(state.openCodeEnabled
        ? [null, ["backendHelp", "后端说明", "info"]]
        : []),
    ]);
  if (act === "backendHelp")
    return dialog(
      "执行后端",
      `<p>Pi 是默认后端。选择 OpenCode 后，由服务端运行 OpenCode CLI 调度工具。两者共用当前模型、历史、工作区和工具审批。</p><p>在服务器安装支持 ACP 的 OpenCode CLI，将可执行文件的绝对路径写入 <code>.env</code> 的 <code>PI_OPENCODE_BIN</code>，然后重启服务。Windows 请指向 opencode.exe。</p><p>待本轮结束后，点击输入框上方的后端名称切换。切换不改变模型，也不会读取 OpenCode 的登录和插件配置。</p>`,
    );
  if (act === "setBackend") {
    if (hasRun()) return toast("请先停止或等待本轮结束");
    if (id !== "pi" && id !== "opencode") return;
    await update({ backend: id });
    localStorage.backend = id;
    return;
  }
  if (act === "model")
    return menu(el, [
      ...state.models.map((m) => [
        "setModel",
        m.id,
        m.id === s.model ? "check" : "cpu",
        m.id,
      ]),
      null,
      ["prefs", "模型设置", "settings-2", "models"],
    ]);
  if (act === "setModel") {
    await update({ model: id, thinking: "off" });
    localStorage.model = id;
    return;
  }
  if (act === "thinking")
    return menu(
      el,
      ["off", "low", "medium", "high", "max"].map((x) => [
        "effort",
        x,
        s.thinking === x ? "check" : "brain",
        x,
      ]),
    );
  if (act === "effort") return update({ thinking: id as Options["thinking"] });
  if (act === "permission")
    return menu(el, [
      ["perm", "仅可查看", "eye", "read"],
      ["perm", "修改前询问", "shield", "ask"],
      ["perm", "工作区内修改", "shield-check", "workspace"],
      ["perm", "完全权限", "shield-alert", "full", "danger"],
    ]);
  if (act === "perm") {
    if (
      id === "full" &&
      !confirm(
        "本会话的模型将无需逐次审批便能以服务账户执行命令，包括访问工作区之外的文件。仅在隔离环境中启用。确认继续？",
      )
    )
      return;
    await update({ permission: id as Options["permission"] });
    localStorage.permission = id === "full" ? "workspace" : id;
    return;
  }
  if (act === "mode")
    return menu(el, [
      ...profiles.map((p) => [
        "setProfile",
        p.name,
        p.id === (s.profile || "standard") && s.mode !== "plan"
          ? "check"
          : "shapes",
        p.id,
      ]),
      null,
      ["setMode", "计划模式 · 只读", "map", "plan"],
      ["preset", "Agent 角色", "bot"],
    ]);
  if (act === "plan")
    return update({ mode: s.mode === "plan" ? "normal" : "plan" });
  if (act === "setProfile" && validProfile(id))
    return update({ mode: "normal", profile: id });
  if (act === "setMode")
    return update({ mode: id === "plan" ? "plan" : "normal" });
  if (act === "preset") {
    const presets = state.plugins.filter(
      (p) => p.type === "preset" && p.enabled,
    );
    return dialog(
      "Agent 角色",
      select(
        "从插件载入",
        "preset",
        [{ id: "", name: "手动输入" }, ...presets],
        "",
      ) + field("系统提示词，留空恢复默认", "instruction", s.preset, "area"),
      (a) =>
        update({ preset: byId("plugins", a.preset)?.content || a.instruction }),
    );
  }
  if (act === "goal")
    return dialog(
      "会话目标",
      field("目标将加入后续每轮请求，清空可结束", "goal", s.goal, "area") +
        field(
          "每次发送最多自动推进轮数（1 至 5）",
          "goalRounds",
          s.goalRounds || 1,
          "number",
          'min="1" max="5"',
        ) +
        field("暂停目标", "goalPaused", !!s.goalPaused, "check"),
      (a) =>
        update({
          goal: a.goal,
          goalPaused: a.goalPaused,
          goalRounds: Number(a.goalRounds),
        }),
    );
  if (act === "todo")
    return dialog(
      "待办清单",
      field(
        "每行一项，已完成的项以 [x] 开头",
        "list",
        (s.todos || []).map((t) => (t.done ? "[x] " : "") + t.text).join("\n"),
        "area",
      ),
      (a) =>
        update({
          todos: String(a.list)
            .split("\n")
            .filter(Boolean)
            .map((t) => ({
              done: t.startsWith("[x]"),
              text: t.replace(/^\[x\]\s*/, ""),
            })),
        }),
    );
  if (act === "compact") {
    if (!sid) throw Error("会话为空");
    toast("正在生成摘要…");
    await api("compact", { id: sid });
    await refresh();
    return toast("已压缩上下文，原记录保留");
  }
  if (act === "plugins" || act === "tasks") {
    query = "";
    pluginFilter = "all";
    return navigate(act);
  }
  if (act === "pinPlugin") {
    const key = "pin:" + id;
    localStorage[key] = localStorage[key] === "yes" ? "no" : "yes";
    renderSidebar();
    renderPage();
    draw();
    return;
  }
  if (act === "shortcut") {
    const plugin = shortcutPlugins().find((p) => p.id === id);
    if (!plugin) return;
    if (plugin.type === "skill" || plugin.type === "preset") {
      navigate("chat");
      if (plugin.type === "preset") {
        await update({ preset: plugin.content });
        return toast("已切换角色 · " + plugin.name);
      }
      promptBox.value =
        (promptBox.value ? promptBox.value + "\n" : "") + plugin.content;
      resizeInput();
      promptBox.focus();
      return;
    }
    if (plugin.type === "mcp") return action("probePlugin", id);
    return pluginDialog(id);
  }
  if (act === "docs") {
    window.open("/docs/", "_blank", "noopener,noreferrer");
    return;
  }
  if (act === "more")
    return menu(el, [
      ["pluginFilter", "浏览更多插件", "blocks", "discover"],
      ["addPlugin", "创建你的插件", "plus"],
      ["docs", "使用文档", "book-open"],
    ]);
  if (act === "settings")
    return menu(el, [
      ["prefs", "设置", "settings", "general"],
      ["prefs", "模型与密钥", "cpu", "models"],
      ["prefs", "用量统计", "chart-column", "usage"],
      ["prefs", "快捷键", "keyboard", "keys"],
      ["docs", "使用文档", "book-open"],
      ["import", "导入聊天记录", "file-input"],
      ["devices", "已连接设备", "monitor-smartphone"],
      ["filterSet", "已归档会话", "archive", "archived"],
    ]);
  if (act === "import")
    return dialog(
      "导入聊天记录",
      '<p>选择 DeepSeek 导出的会话 JSON 或 ZIP。导入当前分支的问答文本，不执行历史工具调用。</p><input type="file" name="archive" accept=".zip,.json" required>',
      async (a) => {
        const chatFiles = await readChatFiles(a.archive);
        const ids = await api("import", {
          files: chatFiles,
          space,
          model: s.model,
        });
        await refresh();
        await openSession(ids[0]);
        toast("已导入 " + ids.length + " 个会话");
      },
      "导入",
    );
  if (act === "devices") {
    const devices: {
      id: string;
      name: string;
      last: number;
      current: boolean;
    }[] = await api("devices");
    dialog(
      "已连接设备",
      '<p class="sub">仅列出此服务的浏览器会话。撤销会关闭对应的事件流和终端。持有访问令牌的设备可重新登录。</p>' +
        devices
          .map((d) =>
            entry(
              "monitor",
              d.current ? "当前浏览器" : "浏览器 · " + time(d.last),
              d.name,
              d.current ? "" : btn("revoke", "断开", "", d.id, "danger"),
            ),
          )
          .join(""),
    );
    return;
  }
  if (act === "revoke") {
    await api("revoke", { id });
    return action("devices");
  }
  if (act === "recordKey") {
    dialog(
      "修改快捷键 · " + shortcuts.find((s) => s.id === id).title,
      '<p>按下新的组合键。推荐使用 Ctrl 或 Command 加 Alt 和字母。Esc 取消。</p><div id="recording" class="sub">等待输入…</div>',
    );
    const record = (e: KeyboardEvent) => {
      if (
        !modal.open ||
        !$("#recording") ||
        e.key === "Escape" ||
        e.key === "Tab"
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      const key = chord(e);
      if (!key) return;
      try {
        saveBinding(id, key);
        modal.close();
        renderShortcutHints();
        renderPage();
        draw();
      } catch (err) {
        $("#recording").textContent = err.message;
      }
    };
    modal.addEventListener("keydown", record);
    modal.addEventListener(
      "close",
      () => modal.removeEventListener("keydown", record),
      { once: true },
    );
    return;
  }
  if (act === "resetKeys" || act === "unbindKey") {
    if (act === "resetKeys") resetBindings();
    else saveBinding(id, "");
    renderShortcutHints();
    renderPage();
    draw();
    return;
  }
  if (act === "prefs" || act === "prefsTab") {
    prefsTab = id;
    return navigate("prefs");
  }
  if (act === "saveSearch" || act === "resetSearch") {
    await api(
      "searchSettings",
      act === "resetSearch"
        ? {}
        : {
            searchUrl: $("[name=searchUrl]").value,
            searchCount: Number($("[name=searchCount]").value),
            searchLimit: Number($("[name=searchLimit]").value),
            searchEnabled: $("[name=searchEnabled]").checked,
            fetchEnabled: $("[name=fetchEnabled]").checked,
          },
    );
    await refresh();
    renderPage();
    return toast("搜索设置已保存");
  }
  if (act === "savePrefs") {
    const args = {
      system: $("[name=system]").value,
      steps: $("[name=steps]").value,
      subModel: $("[name=subModel]").value,
      timeout: $("[name=timeout]").value,
      outputLimit: $("[name=outputLimit]").value,
      mask: $("[name=mask]").checked,
      recommendations: $("[name=recommendations]").checked,
      defaultProfile: $("[name=defaultProfile]").value,
    };
    localStorage.theme = $("[name=theme]").value;
    theme();
    await api("settings", args);
    await refresh();
    if (!sid) draft.profile = args.defaultProfile as Options["profile"];
    return toast("设置已保存");
  }
  if (act === "logout") {
    await api("logout");
    location.reload();
    return;
  }
  if (act === "modelForm") return modelDialog(id);
  if (act === "unmodel" && confirm("移除此模型？")) {
    await api("unmodel", { id });
    return refresh();
  }
  if (act === "probe") {
    if (el instanceof HTMLButtonElement) el.disabled = true;
    el.textContent = "测试中…";
    try {
      const result = await api("probe", { id });
      toast(result.text);
    } finally {
      renderPage();
    }
    return;
  }
  if (act === "taskFilter") {
    taskFilter = id;
    return renderPage();
  }
  if (act === "createTask") return taskDialog(id);
  if (act === "taskLog" && byId("tasks", id).receipts?.length) {
    return dialog(
      "任务执行记录",
      byId("tasks", id)
        .receipts.map((r) => {
          const session = byId("sessions", r.session);
          return entry(
            "clock",
            time(r.at),
            statuses[r.status] + (r.error ? " · " + r.error : ""),
            session ? btn("session", "打开", "", r.session) : "会话已删除",
          );
        })
        .join(""),
    );
  }
  if (act === "taskLog")
    return dialog(
      "任务执行记录",
      state.sessions
        .filter((s) => s.taskId === id || s.id === byId("tasks", id).session)
        .map((s) =>
          entry(
            "clock",
            s.title,
            time(s.updated) + " · " + statuses[s.status],
            btn("session", "打开", "", s.id),
          ),
        )
        .join("") || empty("暂无记录"),
    );
  if (["runTask", "toggleTask", "deleteTask"].includes(act)) {
    if (act === "deleteTask" && !confirm("删除自动化任务？")) return;
    await api("taskAction", {
      id,
      action:
        act === "runTask" ? "run" : act === "toggleTask" ? "toggle" : "remove",
    });
    return refresh();
  }
  if (act === "extensionCommand") {
    const c = runtimeCommands().find((c) => c.path === id);
    if (!c) throw Error("插件指令已失效");
    navigate("chat");
    promptBox.value =
      (promptBox.value ? promptBox.value + "\n" : "") + c.prompt;
    resizeInput();
    promptBox.focus();
    return;
  }
  if (act === "extensionHelp") {
    return dialog(
      "接入 TypeScript 插件",
      "<p>在运行工作台的机器上，进入项目目录，执行下面的命令。把 my-count 换成你的插件 ID。</p>" +
        textBlock("npm run plugin:new -- my-count") +
        "<p>打开命令输出的目录，编辑 plugin.json 和 index.ts。回到这里点击「重新扫描」，核对插件后启用。</p>" +
        "<small>插件拥有服务账号的文件和网络权限。仅加载可信代码，配置中不要填写密钥。</small>" +
        row(
          btn("extensionGuide", "查看插件开发手册", "book-open", "", "outline"),
        ),
    );
  }
  if (act === "extensionGuide") {
    window.open("/docs/#c-extensions", "_blank", "noopener,noreferrer");
    return;
  }
  if (act === "scanExtensions") {
    await api("extension", { action: "scan" });
    await refresh();
    return toast("已扫描插件目录");
  }
  if (
    [
      "enableExtension",
      "disableExtension",
      "reloadExtension",
      "configureExtension",
    ].includes(act)
  ) {
    const p = state.extensions.find((x) => x.id === id);
    if (!p) throw Error("插件已移除");
    if (act === "configureExtension") return extensionDialog(p);
    const action =
      act === "enableExtension"
        ? "enable"
        : act === "disableExtension"
          ? "disable"
          : "reload";
    if (
      p.source !== "builtin" &&
      action !== "disable" &&
      !confirm(
        "确认运行 " +
          p.name +
          " (" +
          p.id +
          " · " +
          p.version +
          ")？\n此 Node.js 插件拥有服务账号的主机权限，可访问本机文件和网络。请仅加载已审查的代码。\n入口版本 " +
          p.revision.slice(0, 12),
      )
    )
      return;
    await api("extension", { id, action, revision: p.revision });
    await refresh();
    return toast(
      action === "disable"
        ? "已停用"
        : action === "reload"
          ? "已重载"
          : "已启用",
    );
  }
  if (act === "pluginFilter") {
    pluginFilter = id;
    return navigate("plugins");
  }
  if (act === "addPlugin") return pluginDialog(id);
  if (act === "hideCard") {
    localStorage["hideCard:" + sid] = id;
    renderThread();
    return;
  }
  if (act === "install") {
    await api("plugin", { ...catalog[+id], enabled: true });
    await refresh();
    if (view === "chat") renderThread();
    return toast("插件已启用");
  }
  if (["probePlugin", "togglePlugin", "deletePlugin"].includes(act)) {
    if (act === "deletePlugin" && !confirm("卸载此插件？")) return;
    const p = byId("plugins", id);
    if (
      p.type === "mcp" &&
      (act === "probePlugin" || (act === "togglePlugin" && !p.enabled)) &&
      !confirm("允许执行本机程序 " + p.command + " " + p.args.join(" ") + "？")
    )
      return;
    const r = await api("pluginAction", {
      id,
      space,
      action:
        act === "probePlugin"
          ? "probe"
          : act === "togglePlugin"
            ? "toggle"
            : "remove",
    });
    if (act === "probePlugin") toast("工具 · " + r.join("、"));
    return refresh();
  }
  if (act === "drawer") return tab ? closeDrawer() : panel("files");
  if (act === "panel") return panel(id);
  if (act === "openDir") return showFiles(id);
  if (act === "openFile") return openFile(id);
  if (act === "filesUp")
    return showFiles(id.split("/").slice(0, -1).join("/") || ".");
  if (act === "backFiles") return panel("files");
  if (act === "saveFile") {
    const text = $("#editor").value;
    await api("save", { space, ...editFile, text });
    editFile.original = text;
    return toast("已保存");
  }
  if (act === "newFile" || act === "newDir")
    return ask(
      "新建",
      "工作区相对路径",
      folder === "." ? "" : folder + "/",
      async (path) => {
        if (act === "newFile") {
          await api("save", { space, path, text: "", original: null });
          await openFile(path);
        } else {
          await api("file", { space, path, action: "mkdir" });
          await showFiles(folder);
        }
      },
    );
  if (act === "fileMenu")
    return menu(el, [
      ["fileRef", "引用", "at-sign", id],
      ["renameFile", "重命名", "pencil", id],
      ["deleteFile", "删除文件", "trash-2", id, "danger"],
    ]);
  if (act === "renameFile")
    return ask("重命名", "目标路径", id, async (to) => {
      await api("file", { space, path: id, to, action: "rename" });
      await showFiles(folder);
    });
  if (act === "deleteFile" && confirm("从磁盘删除 " + id + "？")) {
    await api("file", { space, path: id, action: "delete" });
    return showFiles(folder);
  }
  if (act === "fileSearch")
    return ask("工作区搜索", "搜索文本", "", async (q) => {
      const data = await api("find", { space, q });
      html(
        "#tools",
        btn("backFiles", "返回", "arrow-left") +
          textBlock(data.join("\n") || "没有匹配结果"),
      );
      draw();
    });
  if (act === "git") {
    const r = await api("git", { space, action: id });
    html("#git", textBlock(r.output || "无变更"));
    return;
  }
  if (act === "undo" && confirm("撤销此次文件修改？")) {
    await api("undo", { id });
    await loadHistory();
    return panel("changes");
  }
  if (act === "jobsScope") {
    unboundJobs = !unboundJobs;
    return panel("jobs");
  }
  if (act === "expandJob") {
    const node = $("#job-" + id);
    node.dataset.expanded = String(node.dataset.expanded !== "true");
    return renderJobs();
  }
  if (act === "copyJob") {
    const jobs = await api("jobs", { space, sid: jobsOwner() });
    const job = jobs.find((j: { id: string }) => j.id === id);
    if (job) {
      await navigator.clipboard.writeText(mask(job.output));
      toast("已复制任务输出");
    }
    return;
  }
  if (act === "job")
    return ask(
      "运行后台命令",
      "以服务进程权限执行，最长 " + (state.settings.timeout || 600) + " 秒",
      "",
      async (command) => {
        await api("job", { space, command, sid: jobsOwner() });
        await panel("jobs");
      },
      "area",
    );
  if (act === "kill") {
    await api("kill", { space, id, sid: jobsOwner() });
    return panel("jobs");
  }
  if (act === "newTerminal")
    return terminal("create", "", {
      shell: ($("#shellSelect") as HTMLSelectElement).value,
    });
  if (act === "renameTerminal")
    return ask(
      "重命名终端",
      "终端名称",
      ($("#termSelect") as HTMLSelectElement).selectedOptions[0].text,
      (name) => terminal("rename", id, { name }),
    );
  if (act === "endTerminal" && confirm("结束终端及其中的进程？"))
    return terminal("kill", id);
  if (act === "reconnectTerminal") return terminal();
  if (act === "takeTerminal")
    return socket?.send(JSON.stringify({ take: true }));
  if (act === "jump") {
    if (trace) {
      trace = false;
      selectors();
      renderThread();
    }
    const items = $("#messages").children;
    items[+id]?.scrollIntoView({ block: "center" });
    if (narrow.matches) closeDrawer();
  }
}

document.addEventListener(
  "click",
  guard(async (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
    if (!pop.contains(e.target as Node) || el) pop.hidden = true;
    if (!el) return;
    e.preventDefault();
    await action(el.dataset.act, el.dataset.id || "", el);
  }),
);
document.addEventListener(
  "contextmenu",
  guard(async (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>(
      '#sessions button[data-act="session"],#sessions button[data-act="workspace"],#tools button[data-act="openFile"]',
    );
    if (!target) return;
    e.preventDefault();
    const id = target.dataset.id;
    if (target.dataset.act === "openFile")
      menu(target, [
        ["openFile", "打开", "file", id],
        ["fileRef", "添加引用", "at-sign", id],
        ["downloadFile", "下载", "download", id],
      ]);
    else
      await action(
        target.dataset.act === "session" ? "sessionMenu" : "workspaceMenu",
        id,
        target,
      );
    pop.style.left =
      Math.max(4, Math.min(innerWidth - pop.offsetWidth - 6, e.clientX)) + "px";
    pop.style.top =
      Math.max(4, Math.min(innerHeight - pop.offsetHeight - 6, e.clientY)) +
      "px";
  }),
);
document.addEventListener(
  "keydown",
  guard(async (e) => {
    if (e.key === "Escape") pop.hidden = true;
    if (modal.open || (e.target as HTMLElement).closest("#term")) return;
    if (!state || $("#app").hidden || e.isComposing) return;
    const key = chord(e);
    const shortcut = key && shortcuts.find((item) => binding(item.id) === key);
    if (shortcut) {
      e.preventDefault();
      if (e.repeat) return;
      const id = shortcut.id;
      if (id === "keys" || id === "preferences") {
        await action("prefs", id === "keys" ? "keys" : "general");
        return;
      }
      if (
        ["drawer", "focus", "terminal", "trace"].includes(id) &&
        view !== "chat"
      )
        navigate("chat");
      if (id === "focus") {
        promptBox.focus();
        return;
      }
      if (id === "terminal") {
        await panel("terminal");
        return;
      }
      if (id === "trace" && !sid) {
        toast("请先打开会话");
        return;
      }
      await action(id);
      return;
    }
    if (
      e.target === promptBox &&
      e.key === "Enter" &&
      !e.isComposing &&
      !e.shiftKey
    ) {
      e.preventDefault();
      await send(e.ctrlKey);
    }
  }),
);
$("#stream").onscroll = (e) => {
  const t = e.target as HTMLElement;
  sticky = t.scrollHeight - t.scrollTop - t.clientHeight < 90;
};
promptBox.oninput = guard(async () => {
  resizeInput();
  await suggestions();
});
promptBox.onpaste = guard(async (e) => {
  if (e.clipboardData.files.length) {
    e.preventDefault();
    await attach(e.clipboardData.files);
  }
});
$("#upload").onchange = guard(async (e) => {
  await attach($("#upload").files);
  $("#upload").value = "";
});
$("#box").ondragover = (e) => e.preventDefault();
$("#box").ondrop = guard(async (e) => {
  e.preventDefault();
  await attach(e.dataTransfer.files);
});
for (const b of document.querySelectorAll<HTMLElement>("[data-icon]"))
  html(b, icon(b.dataset.icon));
async function boot(token: string) {
  theme();
  if (token) await api("login", { token });
  state = await api("state");
  const selected =
    token &&
    state.models.find((m) => m.id === launchModel && m.source === "codex");
  if (selected) localStorage.model = selected.id;
  resetDraft();
  $("#gate").hidden = true;
  $("#app").hidden = false;
  $("#app").classList.toggle("fold", narrow.matches);
  await openSession(
    selected ? "" : byId("sessions", localStorage.sid)?.id || "",
    spaceOf(localStorage.space).id,
  );
  events();
}
$("#login").onsubmit = async (e) => {
  e.preventDefault();
  try {
    await boot($("#login input").value);
    $("#login input").value = "";
  } catch (err) {
    $("#login small").textContent = err.message;
  }
};
setupResize();
const launchModel = new URLSearchParams(location.hash.slice(1)).get("model");
const launchToken = new URLSearchParams(location.hash.slice(1)).get("token");
if (launchToken) history.replaceState(null, "", location.pathname);
boot(launchToken).catch((e) => {
  $("#gate").hidden = false;
  $("#login small").textContent = e.message;
});
