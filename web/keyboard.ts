export const shortcuts = [
  { id: "new", title: "新建会话", keys: "Mod+Alt+N" },
  { id: "search", title: "搜索会话", keys: "Mod+K" },
  { id: "sidebar", title: "切换左侧栏", keys: "Mod+\\" },
  { id: "drawer", title: "切换右侧栏", keys: "Mod+Alt+B" },
  { id: "preferences", title: "通用设置", keys: "Mod+," },
  { id: "keys", title: "快捷键", keys: "Mod+/" },
  { id: "terminal", title: "打开终端", keys: "Mod+Alt+T" },
  { id: "focus", title: "聚焦输入框", keys: "Mod+Alt+I" },
  { id: "trace", title: "切换轨迹", keys: "Mod+Alt+Y" },
];
const mac = /Mac|iPhone|iPad/.test(navigator.platform);
export function chord(e: KeyboardEvent) {
  const key =
    e.code.match(/^(?:Key|Digit)([A-Z0-9])$/)?.[1] ||
    (
      {
        Slash: "/",
        Backslash: "\\",
        Comma: ",",
        Period: ".",
        Backquote: "`",
      } as Record<string, string>
    )[e.code];
  if (!key) return "";
  return [
    e.metaKey || e.ctrlKey ? "Mod" : "",
    e.altKey ? "Alt" : "",
    e.shiftKey ? "Shift" : "",
    key,
  ]
    .filter(Boolean)
    .join("+");
}
export function binding(id: string) {
  return (
    localStorage.getItem("binding:" + id) ??
    shortcuts.find((k) => k.id === id)?.keys ??
    ""
  );
}
export function caption(id: string) {
  return (
    binding(id)
      .replace("Mod", mac ? "⌘" : "Ctrl")
      .split("+")
      .join(" + ") || "未设置"
  );
}
export function saveBinding(id: string, value: string) {
  if (!shortcuts.some((k) => k.id === id)) throw Error("未知操作");
  if (
    value &&
    !/^(Mod\+(?:Alt\+|Shift\+)|Alt\+Shift\+|Mod\+[K,./\\]$)/.test(value)
  )
    throw Error("请使用 Ctrl 或 Command 搭配 Alt 或 Shift 的组合键。");
  const conflict = shortcuts.find(
    (k) => value && k.id !== id && binding(k.id) === value,
  );
  if (conflict)
    throw Error("与「" + conflict.title + "」冲突，请换一个组合键。");
  localStorage.setItem("binding:" + id, value);
}
export function resetBindings() {
  for (const item of shortcuts) localStorage.removeItem("binding:" + item.id);
}
export function setupResize() {
  for (const handle of document.querySelectorAll<HTMLElement>(
    "[data-resize]",
  )) {
    const side = handle.dataset.resize === "side",
      key = "width:" + handle.dataset.resize,
      prop = side ? "--sideWidth" : "--drawerWidth";
    const set = (value: number) => {
      const width = Math.round(
        Math.max(side ? 206 : 300, Math.min(side ? 420 : 900, value)),
      );
      document.documentElement.style.setProperty(prop, width + "px");
      localStorage[key] = String(width);
    };
    if (Number(localStorage[key])) set(Number(localStorage[key]));
    handle.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      document.body.classList.add("resizing");
    };
    handle.onpointermove = (e) => {
      if (handle.hasPointerCapture(e.pointerId))
        set(side ? e.clientX : innerWidth - e.clientX);
    };
    handle.onlostpointercapture = () =>
      document.body.classList.remove("resizing");
    handle.ondblclick = () => {
      document.documentElement.style.removeProperty(prop);
      localStorage.removeItem(key);
    };
    handle.onkeydown = (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      set(
        handle.parentElement.offsetWidth +
          (side ? 1 : -1) * (e.key === "ArrowLeft" ? -12 : 12),
      );
    };
  }
}
