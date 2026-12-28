import type { ChildHost } from "./ports.ts";
import type { Session } from "../shared/types.ts";
import { check, required, textOf, uuid } from "./store.ts";

interface Report {
  truncated?: boolean;
  agent: string;
  id: string;
  status: Session["status"] | "message";
  text: string;
}

// Parent mail is in memory. The child transcript is the durable result.
export class ChildAgents {
  private mail = new Map<string, Report[]>();
  private listeners = new Map<string, Set<() => void>>();
  private tracked = new Set<string>();
  private host: ChildHost;
  constructor(host: ChildHost) {
    this.host = host;
  }

  private children(parent: Session) {
    return this.host.db
      .all("sessions")
      .filter((s) => s.parent === parent.id && s.space === parent.space);
  }
  list(session: Session) {
    const parent = session.parent ? this.host.session(session.parent) : session;
    const children = this.children(parent);
    return {
      running: children.filter((c) => this.host.isRunning(c.id)).length,
      limit: 6,
      agents: [parent, ...children].map((c) => ({
        id: c.id,
        name: c.parent ? c.agentName || c.id : "lead",
        description: c.title,
        status: c.status,
        model: c.model,
      })),
    };
  }
  private capacity(parent: Session) {
    check(
      !parent.parent && this.list(parent).running < 6,
      "最多同时运行六个直属子会话",
    );
  }
  start(
    parent: Session,
    args: {
      prompt: string;
      description?: string;
      name?: string;
      model?: string;
    },
    fork: boolean,
  ) {
    this.capacity(parent);
    const names = new Set(this.children(parent).map((c) => c.agentName));
    let n = 1;
    while (names.has("agent-" + n)) n++;
    const name = args.name ?? "agent-" + n;
    check(
      /^[a-z][a-z0-9-]{0,31}$/.test(name) &&
        name !== "lead" &&
        !names.has(name),
      "子会话名称无效或已使用",
    );
    const prompt = required(args.prompt);
    const child = this.host.childSession(
      parent,
      prompt,
      fork,
      fork ? parent.model : args.model,
    );
    this.host.update(child.id, {
      agentName: name,
      title: args.description?.trim().slice(0, 100) || child.title,
    });
    this.dispatch(parent.id, { ...child, agentName: name }, prompt);
    return { agent: name, name, id: child.id };
  }
  async send(sender: Session, to: string, message: string) {
    const target = required(to, 100);
    const text = required(message, 10000);
    const messageId = uuid();
    if (sender.parent) {
      check(
        sender.agentName && target === "lead" && this.tracked.has(sender.id),
        "只能向委派方报告",
      );
      this.post(sender.parent, {
        id: sender.id,
        agent: sender.agentName,
        text,
        status: "message",
      });
    } else {
      const child = this.children(sender).find(
        (c) => c.id === target || c.agentName === target,
      );
      check(child && !child.archived, "找不到当前会话的直属子会话");
      if (this.host.isRunning(child.id)) {
        check(this.tracked.has(child.id), "该子会话由其他操作启动");
        await this.host.run(child.id, { text, steer: true });
      } else {
        this.capacity(sender);
        this.dispatch(sender.id, child, text);
      }
    }
    return { messageId };
  }
  private dispatch(parent: string, child: Session, text: string) {
    this.tracked.add(child.id);
    const finish = (status: Report["status"], result: string) => {
      this.tracked.delete(child.id);
      this.post(parent, {
        id: child.id,
        agent: child.agentName || child.id,
        status,
        text: result.slice(-10000),
      });
    };
    void this.host
      .run(child.id, { text })
      .then(() => {
        const end = this.host.session(child.id);
        const last = this.host.db.history(child.id).at(-1);
        finish(
          end.status,
          end.error || (last?.role === "assistant" ? textOf(last) : ""),
        );
      })
      .catch((error) => finish("error", error.message));
  }
  private post(parent: string, report: Report) {
    const queue = this.mail.get(parent) ?? [];
    queue.push(report);
    this.mail.set(parent, queue);
    this.signal(parent);
    this.host.notifyOwner(parent);
  }
  take(id: string, maxSize = 70000) {
    const queue = this.mail.get(id) ?? [];
    const rows: Report[] = [];
    let remaining = maxSize;
    while (queue.length) {
      const next = queue[0];
      const size = JSON.stringify(next).length + 1;
      if (size > remaining) {
        if (rows.length) break;
        // Keep a very large result readable without cutting the JSON wrapper.
        rows.push({ ...next, text: next.text.slice(-3500), truncated: true });
        queue.shift();
        break;
      }
      remaining -= size;
      rows.push(queue.shift());
    }
    if (!queue.length) this.mail.delete(id);
    return rows;
  }
  private collect(id: string, timedOut: boolean) {
    const messages = this.take(id, 28000);
    return {
      timedOut,
      messages,
      more: this.mail.has(id),
      jobsPending: this.host.jobs.pendingNotice(id),
    };
  }
  signal(id: string) {
    for (const done of this.listeners.get(id) || []) done();
  }
  async wait(id: string, timeout: number = 30000, signal?: AbortSignal) {
    check(
      Number.isInteger(timeout) && timeout >= 10000 && timeout <= 3600000,
      "等待时长应为 10000 至 3600000 毫秒",
    );
    signal?.throwIfAborted();
    if (this.mail.has(id) || this.host.jobs.pendingNotice(id))
      return this.collect(id, false);
    const timedOut = await new Promise<boolean>((resolve, reject) => {
      const group = this.listeners.get(id) ?? new Set<() => void>();
      const release = () => finish(false);
      const finish = (expired: boolean) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", release);
        group.delete(release);
        if (!group.size) this.listeners.delete(id);
        if (signal?.aborted) reject(signal.reason);
        else resolve(expired);
      };
      const timer = setTimeout(() => finish(true), timeout);
      group.add(release);
      this.listeners.set(id, group);
      signal?.addEventListener("abort", release, { once: true });
    });
    return this.collect(id, timedOut);
  }
}
