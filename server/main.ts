import type { IncomingMessage } from "node:http";
import type { ServerResponse } from "node:http";
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { Store, check } from "./store.ts";
import { createApi } from "./api/index.ts";
import { seedModels } from "./models.ts";
import { Terminals } from "./process.ts";
import { resolve, join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import type { Emit } from "../shared/events.ts";
import { Engine } from "./engine.ts";
import { configureCodex } from "./codex.ts";
import { serveDocs } from "./docs.ts";
import { Devices } from "./devices.ts";

const base = fileURLToPath(new URL("../", import.meta.url));
const db = new Store(
  resolve(process.env.PI_DATA || ".data"),
  resolve(process.env.PI_WORKSPACE || ".workspace"),
);
seedModels(db);
configureCodex(db);
const clients = new Set<ServerResponse>();
const emit: Emit = (event, data) => {
  const line = "event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n";
  for (const res of clients) res.write(line);
};
const engine = new Engine(db, emit);
const host = process.env.PI_HOST || "127.0.0.1";
const token = process.env.PI_TOKEN || randomBytes(24).toString("hex");
check(
  token.length >= 16 && (host === "127.0.0.1" || !!process.env.PI_TOKEN),
  "非本机监听要求显式设置至少 16 字符的 PI_TOKEN",
);
const devices = new Devices();
function equal(a: unknown, b: string) {
  return (
    typeof a === "string" &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
function verify(req: IncomingMessage) {
  return (
    (!req.headers.origin ||
      new URL(req.headers.origin).host === req.headers.host) &&
    (equal(req.headers.authorization, "Bearer " + token) ||
      devices.authenticated(req))
  );
}
const vendor: Record<string, string> = {
  "xterm.css": "@xterm/xterm/css/xterm.css",
};
function staticFile(path: string, res: ServerResponse) {
  const name = path === "/" ? "index.html" : path.slice(1);
  check(/^[\w-]+\.(html|js|css|svg)$/.test(name), "404");
  const data = readFileSync(
    Object.hasOwn(vendor, name)
      ? join(base, "node_modules", vendor[name])
      : join(base, "web", name),
  );
  res.setHeader(
    "Content-Type",
    {
      ".html": "text/html",
      ".css": "text/css",
      ".js": "text/javascript",
      ".svg": "image/svg+xml",
    }[extname(name)] + "; charset=utf-8",
  );
  res.end(data);
}
const api = createApi(engine);
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-src blob: https:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/healthz") return res.end('{"ok":true}');
    if (path === "/docs" || path.startsWith("/docs/"))
      return serveDocs(path, base, res, verify(req));
    if (!path.startsWith("/api/")) return staticFile(path, res);
    if (path !== "/api/login" && !verify(req)) {
      res.statusCode = 401;
      return res.end('{"error":"请使用启动令牌登录"}');
    }
    if (path === "/api/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "X-Accel-Buffering": "no",
      });
      res.write(": connected\n\n");
      clients.add(res);
      res.on(
        "close",
        devices.track(req, () => res.end()),
      );
      res.on("close", () => clients.delete(res));
      return;
    }
    check(
      req.method === "POST" &&
        req.headers["content-type"]?.startsWith("application/json"),
      "需要 JSON POST",
    );
    const data = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      check(size <= 16 * 1024 * 1024, "请求超过 16 MB");
      data.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(data).toString() || "{}");
    if (path === "/api/login") {
      check(equal(body.token, token), "令牌错误");
      res.setHeader("Set-Cookie", devices.login(req));
      return res.end("{}");
    }
    if (path === "/api/logout") {
      devices.logout(req);
      res.setHeader(
        "Set-Cookie",
        "pi_web=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      );
      return res.end("{}");
    }
    if (path === "/api/devices")
      return res.end(JSON.stringify(devices.list(req)));
    if (path === "/api/revoke") {
      devices.revoke(body.id);
      return res.end("{}");
    }
    if (path === "/api/terminals")
      return res.end(JSON.stringify(terminals.manage(req, devices, db, body)));
    const result = await api(path.slice(5), body);
    res.end(JSON.stringify(result ?? {}));
  } catch (e) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: e.message }));
  }
});
await engine.extensions.start();
process.once("exit", () => engine.jobs.shutdown());
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.once(signal, async () => {
    server.close();
    clearInterval(schedule);
    await engine.shutdown();
    process.exit(0);
  });
const terminals = new Terminals();
terminals.listen(server, verify, devices);
const schedule = setInterval(() => engine.automation.tick(), 2000).unref();
setInterval(() => {
  for (const c of clients) c.write(": keepalive\n\n");
}, 15000).unref();
server.listen(Number(process.env.PORT ?? 8787), host, () => {
  console.log(
    "Pi Web http://" +
      host +
      ":" +
      (server.address() as import("node:net").AddressInfo).port +
      "/" +
      (process.env.PI_TOKEN ? "" : "#token=" + token),
  );
});
