import { randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { check } from "./store.ts";

interface Device {
  id: string;
  name: string;
  last: number;
  close: Set<() => void>;
}
export class Devices {
  private sessions = new Map<string, Device>();
  private cookie(req: IncomingMessage) {
    return req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith("pi_web="))
      ?.slice(7);
  }
  owner(req: IncomingMessage) {
    return this.sessions.get(this.cookie(req))?.id || "bearer";
  }
  authenticated(req: IncomingMessage) {
    const device = this.sessions.get(this.cookie(req));
    if (device) device.last = Date.now();
    return !!device;
  }
  login(req: IncomingMessage) {
    this.logout(req);
    const cookie = randomBytes(32).toString("hex");
    this.sessions.set(cookie, {
      id: randomUUID(),
      name: req.headers["user-agent"]?.slice(0, 180) || "浏览器",
      last: Date.now(),
      close: new Set(),
    });
    return "pi_web=" + cookie + "; HttpOnly; SameSite=Strict; Path=/";
  }
  list(req: IncomingMessage) {
    return [...this.sessions].map(([cookie, { id, name, last }]) => ({
      id,
      name,
      last,
      current: cookie === this.cookie(req),
    }));
  }
  track(req: IncomingMessage, close: () => void) {
    const device = this.sessions.get(this.cookie(req));
    device?.close.add(close);
    return () => device?.close.delete(close);
  }
  logout(req: IncomingMessage) {
    const id = this.sessions.get(this.cookie(req))?.id;
    if (id) this.revoke(id);
  }
  revoke(id: string) {
    const row = [...this.sessions].find(([, d]) => d.id === id);
    check(row, "设备已失效");
    this.sessions.delete(row[0]);
    for (const close of row[1].close) close();
  }
}
