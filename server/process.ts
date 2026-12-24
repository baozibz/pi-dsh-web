import type { Server, IncomingMessage } from "node:http";
import type { Store } from "./store.ts";
import type { Plugin } from "../shared/types.ts";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import { WebSocketServer } from "ws";
import pty from "@lydell/node-pty";
import { check, uuid, required } from "./store.ts";

const win = process.platform === "win32";
const shell = win
  ? process.env.SystemRoot +
    "\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
  : "/bin/bash";
const init = win ? ["-NoLogo", "-NoProfile"] : [];
function env() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(path|systemroot|windir|temp|tmp|userprofile|home|lang|term|comspec|pathext|appdata|localappdata|username|user|programfiles|programdata|programfiles\(x86\)|psmodulepath|systemdrive|os|homedrive|homepath)$/i.test(
        k,
      ),
    ),
  );
}
export function terminal(
  server: Server,
  verify: (request: IncomingMessage) => boolean,
  store: Store,
  devices: import("./devices.ts").Devices,
) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 65536 });
  server.on("upgrade", (req, socket, head) => {
    try {
      const url = new URL(req.url, "http://localhost");
      check(verify(req) && url.pathname === "/terminal", "未授权");
      const cwd = store.folder(url.searchParams.get("space"));
      sockets.handleUpgrade(req, socket, head, (ws) => {
        ws.on(
          "close",
          devices.track(req, () => ws.terminate()),
        );
        let term: pty.IPty;
        try {
          term = pty.spawn(shell, init, {
            cwd,
            cols: 88,
            rows: 25,
            name: "xterm-256color",
            env: { ...env(), TERM: "xterm-256color" },
          });
          term.onData((data) => {
            if (ws.readyState === 1) ws.send(data);
          });
          term.onExit(() => ws.close());
          ws.on("message", (raw) => {
            try {
              const msg = JSON.parse(raw.toString());
              if (typeof msg.data === "string") term.write(msg.data);
              else if (
                [msg.cols, msg.rows].every(
                  (n) => Number.isInteger(n) && n >= 2 && n < 1000,
                )
              )
                term.resize(msg.cols, msg.rows);
            } catch {
              ws.close();
            }
          });
          ws.on("error", () => ws.close());
          ws.on("close", () => {
            try {
              term.kill();
            } catch {}
          });
        } catch (e) {
          ws.send("启动失败 " + e.message);
          ws.close();
        }
      });
    } catch {
      socket.destroy();
    }
  });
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
export class Jobs {
  timeout = 600;
  outputLimit = 64000;
  items = new Map();
  list(space: string) {
    return [...this.items.values()]
      .filter((j) => j.space === space)
      .map(({ child, promise, ...rest }) => rest)
      .reverse();
  }
  stop(id: string, space: string) {
    const j = this.items.get(id);
    check(j?.space === space, "找不到任务");
    if (j.child && j.code == null) {
      if (win)
        execFile(
          "taskkill",
          ["/pid", String(j.child.pid), "/t", "/f"],
          { windowsHide: true },
          () => {},
        );
      else
        try {
          process.kill(-j.child.pid, "SIGKILL");
        } catch {}
    }
  }
  start(cwd: string, space: string, command: string, signal?: AbortSignal) {
    required(command, 20000);
    check(
      [...this.items.values()].filter((j) => j.child).length < 12,
      "后台任务已满",
    );
    const id = uuid();
    const child = spawn(shell, [...init, win ? "-Command" : "-c", command], {
      cwd,
      env: env(),
      windowsHide: true,
      detached: !win,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const job: {
      id: string;
      space: string;
      command: string;
      child?: typeof child;
      started: number;
      output: string;
      code: number | null;
      promise?: Promise<{ code: number; output: string }>;
    } = {
      id,
      space,
      command,
      child,
      started: Date.now(),
      output: "",
      code: null,
    };
    this.items.set(id, job);
    for (const stream of [child.stdout, child.stderr])
      stream
        .setEncoding("utf8")
        .on(
          "data",
          (s) => (job.output = (job.output + s).slice(-this.outputLimit)),
        );
    const stop = () => this.stop(id, space);
    const timer = setTimeout(stop, this.timeout * 1000);
    signal?.addEventListener("abort", stop, { once: true });
    job.promise = new Promise((resolve) => {
      child.on("error", (e) => (job.output += e.message));
      child.on("close", (code) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", stop);
        job.code = code ?? -1;
        delete job.child;
        resolve({ code: job.code, output: job.output });
        if (this.items.size > 100)
          for (const [k, v] of this.items)
            if (!v.child) {
              this.items.delete(k);
              break;
            }
      });
    });
    return job;
  }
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
}
