import type { Server, IncomingMessage } from "node:http";
import type { Store } from "./store.ts";
import type { Plugin } from "../shared/types.ts";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import { WebSocketServer, type WebSocket } from "ws";
import pty from "@lydell/node-pty";
import { check, uuid, required } from "./store.ts";

const win = process.platform === "win32";
export const shell = win
  ? process.env.SystemRoot +
    "\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
  : "/bin/bash";
export const init = win ? ["-NoLogo", "-NoProfile"] : [];
export function env() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(path|systemroot|windir|temp|tmp|userprofile|home|lang|term|comspec|pathext|appdata|localappdata|username|user|programfiles|programdata|programfiles\(x86\)|psmodulepath|systemdrive|os|homedrive|homepath)$/i.test(
        k,
      ),
    ),
  );
}
const shells: Record<string, string> = win
  ? { PowerShell: shell, CMD: process.env.SystemRoot + "\\System32\\cmd.exe" }
  : { bash: shell, sh: "/bin/sh" };
interface ConsoleSession {
  id: string;
  space: string;
  owner: string;
  name: string;
  shell: string;
  process: pty.IPty;
  peers: Set<WebSocket>;
  writer?: WebSocket;
  buffer: string;
  timer?: NodeJS.Timeout;
  release?: () => void;
}
export class Terminals {
  private rows = new Map<string, ConsoleSession>();
  private drop(row: ConsoleSession, kill = true) {
    if (!this.rows.delete(row.id)) return;
    clearTimeout(row.timer);
    row.release?.();
    for (const peer of row.peers) peer.close(1000, "exit");
    if (kill)
      try {
        row.process.kill();
      } catch {}
  }
  private idle(row: ConsoleSession) {
    clearTimeout(row.timer);
    if (!row.peers.size && this.rows.has(row.id))
      row.timer = setTimeout(() => this.drop(row), 900000).unref();
  }
  private broadcast(row: ConsoleSession) {
    for (const peer of row.peers)
      if (peer.readyState === 1)
        peer.send(JSON.stringify({ control: peer === row.writer }));
  }
  private owned(owner: string, space: string, id: string) {
    const row = this.rows.get(id);
    check(row && row.owner === owner && row.space === space, "终端已失效");
    return row;
  }
  manage(
    req: IncomingMessage,
    devices: import("./devices.ts").Devices,
    store: Store,
    input: {
      space: string;
      id?: string;
      op?: string;
      name?: string;
      shell?: string;
    },
  ) {
    const { space, id, op } = input;
    const cwd = store.folder(space);
    const owner = devices.owner(req);
    let selected = "";
    if (op === "create") {
      check(this.rows.size < 16, "终端上限为 16 个，请先结束闲置终端");
      const key = input.shell || Object.keys(shells)[0];
      check(Object.hasOwn(shells, key), "未知 Shell");
      const proc = pty.spawn(shells[key], key === "PowerShell" ? init : [], {
        cwd,
        cols: 88,
        rows: 25,
        name: "xterm-256color",
        env: { ...env(), TERM: "xterm-256color" },
      });
      const row: ConsoleSession = {
        owner,
        space,
        id: uuid(),
        shell: key,
        name: key + " · " + proc.pid,
        process: proc,
        peers: new Set(),
        buffer: "",
      };
      this.rows.set(row.id, row);
      selected = row.id;
      row.release = devices.track(req, () => this.drop(row));
      this.idle(row);
      proc.onExit(() => this.drop(row, false));
      proc.onData((data) => {
        row.buffer = (row.buffer + data).slice(-131072);
        for (const peer of row.peers) {
          if (peer.bufferedAmount > 2000000) peer.terminate();
          else if (peer.readyState === 1) peer.send(JSON.stringify({ data }));
        }
      });
    } else if (op === "rename")
      this.owned(owner, space, id).name = required(input.name, 64);
    else if (op === "kill") this.drop(this.owned(owner, space, id));
    return {
      selected,
      shells: Object.keys(shells),
      rows: [...this.rows.values()]
        .filter((r) => r.space === space && r.owner === owner)
        .map(({ id, name, shell }) => ({ id, name, shell })),
    };
  }
  listen(
    server: Server,
    verify: (req: IncomingMessage) => boolean,
    devices: import("./devices.ts").Devices,
  ) {
    const sockets = new WebSocketServer({ noServer: true, maxPayload: 65536 });
    server.on("upgrade", (req, socket, head) => {
      try {
        const url = new URL(req.url, "http://localhost");
        check(verify(req) && url.pathname === "/terminal", "未授权");
        const row = this.owned(
          devices.owner(req),
          url.searchParams.get("space"),
          url.searchParams.get("id"),
        );
        sockets.handleUpgrade(req, socket, head, (ws) => {
          if (!this.rows.has(row.id)) {
            ws.close();
            return;
          }
          row.peers.add(ws);
          if (!row.writer) row.writer = ws;
          this.idle(row);
          ws.on("error", () => ws.terminate());
          ws.on("close", () => {
            row.peers.delete(ws);
            if (row.writer === ws) row.writer = undefined;
            this.idle(row);
            this.broadcast(row);
          });
          ws.send(JSON.stringify({ data: row.buffer }));
          this.broadcast(row);
          ws.on("message", (raw) => {
            try {
              const msg = JSON.parse(raw.toString());
              if (msg.take) {
                row.writer = ws;
                this.broadcast(row);
                return;
              }
              if (row.writer !== ws) return;
              if (typeof msg.data === "string") row.process.write(msg.data);
              else if (
                [msg.cols, msg.rows].every(
                  (n) => Number.isInteger(n) && n >= 2 && n < 1000,
                )
              )
                row.process.resize(msg.cols, msg.rows);
            } catch {
              ws.close();
            }
          });
        });
      } catch {
        socket.destroy();
      }
    });
  }
}
export async function git(cwd: string, action: string) {
  const args =
    action === "diff"
      ? ["diff", "--no-ext-diff", "--no-textconv", "HEAD", "--"]
      : action === "log"
        ? ["log", "-20", "--oneline"]
        : ["status", "--short", "--branch"];
  return (
    await promisify(execFile)(
      "git",
      ["-c", "core.fsmonitor=false", "--no-pager", ...args],
      {
        cwd,
        env: env(),
        windowsHide: true,
        timeout: 12000,
        maxBuffer: 2000000,
      },
    )
  ).stdout;
}
export class Mcp {
  connections = new Map();
  close(id: string) {
    this.connections.get(id)?.kill();
    this.connections.delete(id);
  }
  async connect(spec: Plugin, cwd: string) {
    const key = spec.id + "@" + cwd;
    if (this.connections.has(key)) return this.connections.get(key);
    const child = spawn(required(spec.command, 1024), spec.args || [], {
      cwd,
      env: env(),
      windowsHide: true,
    });
    child.stderr.resume();
    const pending = new Map();
    let seq = 0;
    const send = (msg: object) =>
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
    const call = (method: string, params = {}, signal?: AbortSignal) =>
      new Promise<Record<string, any>>((resolve, reject) => {
        const id = ++seq;
        const cancel = () => {
          send({
            method: "notifications/cancelled",
            params: { requestId: id },
          });
          end(null, "MCP 已取消或超时");
        };
        const timer = setTimeout(
          cancel,
          method === "tools/call" ? 90000 : 10000,
        );
        const end = (value: Record<string, unknown>, error?: string) => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", cancel);
          pending.delete(id);
          if (error) reject(Error(error));
          else resolve(value);
        };
        pending.set(id, end);
        signal?.addEventListener("abort", cancel, { once: true });
        send({ id, method, params });
      });
    const conn: {
      call: typeof call;
      kill: () => boolean;
      ready?: Promise<unknown[]>;
    } = { call, kill: () => child.kill() };
    this.connections.set(key, conn);
    const cleanup = () => {
      if (this.connections.get(key) === conn) this.connections.delete(key);
      for (const end of pending.values()) end(null, "MCP 服务已退出");
    };
    child.on("error", cleanup);
    child.on("exit", cleanup);
    child.stdin.on("error", cleanup);
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const m = JSON.parse(line);
        if (m.method === "ping") send({ id: m.id, result: {} });
        else pending.get(m.id)?.(m.result, m.error?.message);
      } catch {}
    });
    conn.ready = (async () => {
      await call("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "pi-web", version: "1" },
      });
      send({ method: "notifications/initialized" });
      return (await call("tools/list")).tools;
    })();
    try {
      await conn.ready;
      return conn;
    } catch (e) {
      this.close(key);
      throw e;
    }
  }
  reset(id: string) {
    for (const key of this.connections.keys())
      if (key.startsWith(id + "@")) this.close(key);
  }
  shutdown() {
    for (const key of this.connections.keys()) this.close(key);
  }
}
