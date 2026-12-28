import { Worker } from "node:worker_threads";
import type {
  Contributions,
  Request,
  Response,
  Start,
} from "./extension-worker.ts";
import type { Config, Invocation } from "../shared/extensions.ts";
import { check } from "./store.ts";

type Pending = (error?: Error, text?: string) => void;

export class Runtime {
  private worker: Worker;
  private sequence = 0;
  private pending = new Map<number, Pending>();
  private ready = Promise.withResolvers<Contributions>();
  private disposed = Promise.withResolvers<void>();
  private stopping = false;
  failure?: Error;
  registrations: Contributions;

  constructor(data: Start, notify: () => void) {
    this.worker = new Worker(
      new URL("./extension-worker.ts", import.meta.url),
      {
        workerData: data,
        execArgv: [],
        env: {
          PATH: process.env.PATH,
          ...(process.platform === "win32"
            ? { SystemRoot: process.env.SystemRoot }
            : {}),
        },
      },
    );
    this.worker.on("message", (m: Response) => {
      if (m.op === "ready") this.ready.resolve(m.contributions);
      if (m.op === "disposed") this.disposed.resolve();
      if (m.op === "result")
        this.pending.get(m.call)?.(
          m.error ? Error(m.error) : undefined,
          m.text,
        );
    });
    this.worker.on("error", (e) =>
      this.fail(e instanceof Error ? e : Error(String(e))),
    );
    this.worker.on("exit", (code) => {
      this.disposed.resolve();
      if (!this.stopping) {
        this.fail(Error("插件进程已退出 · " + code));
        notify();
      }
    });
  }
  private send(m: Request) {
    this.worker.postMessage(m);
  }
  private fail(error: Error) {
    this.failure ??= error;
    this.ready.reject(this.failure);
    for (const finish of this.pending.values()) finish(this.failure);
  }
  async start() {
    const timer = setTimeout(() => this.fail(Error("启动插件超时")), 7000);
    try {
      this.registrations = await this.ready.promise;
      if (this.failure) throw this.failure;
      this.worker.unref();
      return this;
    } catch (error) {
      await this.stop();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  async stop() {
    if (this.stopping) return;
    this.stopping = true;
    this.fail(Error("插件已停止"));
    this.send({ op: "dispose" });
    const timer = setTimeout(() => this.disposed.resolve(), 1000);
    await this.disposed.promise;
    clearTimeout(timer);
    await this.worker.terminate();
  }
  call(name: string, args: Config, ctx: Invocation) {
    const { signal, ...context } = ctx;
    signal?.throwIfAborted();
    check(!this.failure && !this.stopping, "插件已停止");
    const spec = this.registrations.tools.find((t) => t.name === name);
    check(
      spec && Object.keys(args).length === Object.keys(spec.parameters).length,
      "工具参数数量不符",
    );
    for (const [key, p] of Object.entries(spec.parameters)) {
      const value = args[key];
      check(
        Object.hasOwn(args, key) &&
          (p.type === "integer"
            ? Number.isSafeInteger(value)
            : typeof value === p.type),
        "参数类型错误 " + key,
      );
    }
    const call = ++this.sequence;
    return new Promise<string>((resolve, reject) => {
      const finish: Pending = (error, text) => {
        this.pending.delete(call);
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        if (error) reject(error);
        else resolve(text);
      };
      const cancel = () => {
        this.send({ op: "cancel", call });
        finish(Error("调用已取消"));
      };
      const timer = setTimeout(() => {
        this.send({ op: "cancel", call });
        finish(Error("插件工具执行超时"));
      }, 30000);
      this.pending.set(call, finish);
      signal?.addEventListener("abort", cancel, { once: true });
      this.send({ op: "call", call, name, args, context });
    });
  }
}
