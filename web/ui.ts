import { createIcons, icons } from "lucide";
import { marked } from "marked";
import DOMPurify from "dompurify";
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
export {
  $,
  esc,
  icon,
  btn,
  html,
  draw,
  promptBox,
  modal,
  pop,
  time,
  age,
  md,
  empty,
  row,
  grow,
  field,
  select,
  toast,
  guard,
  dialog,
  ask,
  menu,
  download,
};
