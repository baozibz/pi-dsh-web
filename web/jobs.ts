import type { JobUpdate } from "../shared/types.ts";
import type { Api } from "./transport.ts";
import { btn, download, draw, html, row, time, toast } from "./ui.ts";

type Entry = {
  info: JobUpdate["info"];
  output: string;
  node: HTMLDetailsElement;
};
const labels = {
  running: "运行中",
  stopping: "正在停止",
  completed: "已完成",
  killed: "已取消",
  failed: "已失败",
};
const preview = 16;

// Each mounted panel owns one set of cursors. In-flight responses can only
// update this panel, never another session or a newly opened drawer.
export function mountJobs(
  root: HTMLElement,
  api: Api,
  owner: { space: string; sid: string },
  mask: (text: string) => string,
) {
  html(
    root,
    '<div class="jobFilters"><input type="search" placeholder="搜索任务或输出" aria-label="搜索任务或输出">' +
      '<select aria-label="任务状态"><option value="">全部状态</option>' +
      '<option value="running">进行中</option><option value="failed">已失败</option>' +
      '<option value="completed">已完成</option><option value="killed">已取消</option></select></div>' +
      '<p class="sub" role="status"></p><div id="jobRows"></div>',
  );
  const search = root.querySelector("input");
  const status = root.querySelector("select");
  const counter = root.querySelector("p");
  const rows = root.querySelector<HTMLElement>("#jobRows");
  const entries = new Map<string, Entry>();

  function render(entry: Entry) {
    const { info: j, node } = entry;
    const live = j.status === "stopping" ? "running" : j.status;
    node.hidden = !!status.value && live !== status.value;
    if (node.hidden) return;
    const label = mask(j.label);
    const query = search.value.trim().toLowerCase();
    const filterLines = query && !label.toLowerCase().includes(query);
    const output = mask(entry.output);
    const lines = output.split(/\r?\n/);
    if (!lines.at(-1)) lines.pop();
    const shown = filterLines
      ? lines.filter((line) => line.toLowerCase().includes(query))
      : lines;
    node.hidden = !!filterLines && !shown.length;
    if (node.hidden) return;
    node.querySelector("summary").textContent =
      label +
      " · " +
      labels[j.status] +
      (j.code === null ? "" : " · 退出 " + j.code);
    node.querySelector("small").textContent =
      (j.kind === "pwsh" ? "PowerShell" : "Bash") +
      " · " +
      time(j.started) +
      (j.ended
        ? " · " + ((j.ended - j.started) / 1000).toFixed(1) + " 秒"
        : "") +
      (j.signal ? " · " + j.signal : "") +
      (j.reason ? " · " + mask(j.reason) : "") +
      (j.dropped ? " · 较早的 " + j.dropped + " 个 UTF-16 单元已丢弃" : "") +
      (filterLines ? " · 仅显示匹配的 " + shown.length + " 行" : "");
    const expand = node.querySelector<HTMLButtonElement>(
      "[data-act=expandJob]",
    );
    const expanded = node.dataset.expanded === "true";
    expand.hidden = shown.length <= preview;
    expand.querySelector("span").textContent = expanded
      ? "收起"
      : "展开其余 " + Math.max(0, shown.length - preview) + " 行";
    const pre = node.querySelector("pre");
    const atEnd = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
    pre.textContent =
      (expanded ? shown : shown.slice(-preview)).join("\n") || "（无输出）";
    if (atEnd) pre.scrollTop = pre.scrollHeight;
    node.querySelector<HTMLButtonElement>("[data-act=kill]").hidden =
      j.status !== "running";
  }
  function count() {
    const visible = [...entries.values()].filter(
      (entry) => !entry.node.hidden,
    ).length;
    counter.textContent = !entries.size
      ? ""
      : !visible
        ? "没有匹配的任务"
        : "显示 " +
          visible +
          " / " +
          entries.size +
          " · 复制和下载包含全部保留输出";
  }
  function repaint() {
    for (const entry of entries.values()) render(entry);
    count();
  }
  search.oninput = status.onchange = repaint;
  function update(changes: JobUpdate[]) {
    const ids = new Set(changes.map(({ info }) => info.id));
    for (const [id, entry] of entries) {
      if (!ids.has(id)) {
        entry.node.remove();
        entries.delete(id);
      }
    }
    if (!ids.size) {
      rows.textContent = "没有后台任务";
      count();
      return;
    }
    if (!entries.size) rows.textContent = "";
    let added = false;
    for (const { info, text, from } of changes.reverse()) {
      const old = entries.get(info.id);
      if (
        old &&
        !text &&
        old.info.status === info.status &&
        old.info.dropped === info.dropped
      )
        continue;
      const node = old?.node ?? document.createElement("details");
      if (!old) {
        node.id = "job-" + info.id;
        node.open = true;
        html(
          node,
          "<summary></summary><small></small><pre></pre>" +
            row(
              btn("copyJob", "复制", "copy", info.id),
              btn("downloadJob", "下载", "download", info.id),
              btn("expandJob", "展开", "chevrons-down", info.id),
              btn("kill", "停止", "square", info.id),
            ),
        );
        rows.prepend(node);
        added = true;
      }
      // Keep only the overlap with the server ring. A gap resets to its
      // earliest retained position, so no bytes are repeated or invented.
      const output =
        old && from > info.dropped
          ? old.output.slice(info.dropped - old.info.dropped) + text
          : text;
      const entry = { info, node, output };
      entries.set(info.id, entry);
      render(entry);
    }
    count();
    if (added) draw();
  }

  let loading = false,
    pending = false;
  async function refresh() {
    if (loading) {
      pending = true;
      return;
    }
    loading = true;
    try {
      do {
        pending = false;
        const cursors = Object.fromEntries(
          [...entries].map(([id, entry]) => [
            id,
            entry.info.dropped + entry.output.length,
          ]),
        );
        let changes: JobUpdate[];
        try {
          changes = await api("jobUpdates", { ...owner, cursors });
        } catch (error) {
          if (!root.isConnected) return;
          // Reconnect or another output event may already have requested a retry.
          if (pending) continue;
          throw error;
        }
        if (!root.isConnected) return;
        update(changes);
      } while (pending);
    } finally {
      loading = false;
    }
  }
  async function action(act: string, id: string) {
    const entry = entries.get(id);
    if (!entry) return;
    if (act === "expandJob") {
      const { node } = entry;
      node.dataset.expanded = String(node.dataset.expanded !== "true");
      render(entry);
    }
    if (act === "copyJob") {
      await navigator.clipboard.writeText(mask(entry.output));
      toast("已复制任务输出");
    }
    if (act === "downloadJob")
      download("job-" + id + ".log", mask(entry.output));
    if (act === "kill") {
      await api("kill", { ...owner, id });
      if (root.isConnected) await refresh();
    }
  }
  return { refresh, repaint, action, close: () => root.remove() };
}
