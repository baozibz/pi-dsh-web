import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { $, esc, btn, html, draw, guard } from "./ui.ts";
import type { Api } from "./transport.ts";
export function createTerminal(
  api: Api,
  workspace: () => string,
  visible: () => boolean,
) {
  let term: Terminal, socket: WebSocket, resize: ResizeObserver;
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
  async function terminal(
    op = "",
    id = "",
    extra: Record<string, string> = {},
  ) {
    detachTerminal();
    const epoch = terminalEpoch;
    const space = workspace();
    const key = "terminal:" + space;
    const data: {
      selected: string;
      rows: { name: string; id: string }[];
      shells: string[];
    } = await api("terminals", { space, op, id, ...extra });
    if (!visible() || space !== workspace() || epoch !== terminalEpoch) return;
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
    const selector = $("#termSelect");
    if (!(selector instanceof HTMLSelectElement)) throw Error("未找到终端列表");
    selector.onchange = guard(async () => {
      sessionStorage[key] = selector.value;
      await terminal();
    });
    term = new Terminal({
      fontSize: 13,
      fontFamily: "Consolas, monospace",
      cursorBlink: true,
      theme: { background: "#17191e" },
    });
    const fit = new FitAddon();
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
          msg.control
            ? ""
            : "此页面当前只读 " + btn("takeTerminal", "接管输入"),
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
        html(
          "#termStatus",
          "终端已断开 " + btn("reconnectTerminal", "重新连接"),
        );
    };
    resize = new ResizeObserver(() => {
      if (ws === socket && visible()) fit.fit();
    });
    resize.observe($("#screen"));
  }

  function takeTerminal() {
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ take: true }));
  }
  return { terminal, detachTerminal, takeTerminal };
}
