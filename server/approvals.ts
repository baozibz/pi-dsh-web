import type { Session, Approval } from "../shared/types.ts";
import type { Emit } from "../shared/events.ts";
import { check, uuid } from "./store.ts";

export class Approvals {
  private readonly emit: Emit;
  private readonly pending = new Map<
    string,
    { item: Approval; finish: (ok: boolean, answer?: string) => void }
  >();
  constructor(emit: Emit) {
    this.emit = emit;
  }
  list() {
    return Array.from(this.pending.values(), ({ item }) => item);
  }
  answer(id: string, ok: boolean, answer?: string) {
    const request = this.pending.get(id);
    check(request, "请求已结束");
    request.finish(ok, answer);
  }
  ask(s: Session, kind: string, detail: string, signal: AbortSignal) {
    const id = uuid();
    return new Promise<string>((resolve, reject) => {
      const cancel = () => finish(false);
      const timer = setTimeout(cancel, 300000);
      const finish = (ok: boolean, answer?: string) => {
        clearTimeout(timer);
        if (!this.pending.delete(id)) return;
        signal?.removeEventListener("abort", cancel);
        this.emit("approval", { sid: s.id });
        if (ok) resolve(answer || "已允许");
        else reject(Error("用户拒绝、取消或等待超时"));
      };
      this.pending.set(id, { item: { id, sid: s.id, kind, detail }, finish });
      signal?.addEventListener("abort", cancel, { once: true });
      this.emit("approval", { sid: s.id });
      if (signal?.aborted) cancel();
    });
  }
}
