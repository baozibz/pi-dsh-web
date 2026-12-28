import type { Session } from "../shared/types.ts";
import {
  appliesTo,
  hasExtensionAccess,
  type ExtensionInfo,
  type ExtensionSetting,
} from "../shared/extensions.ts";
import { check, type Store } from "./store.ts";
import {
  discover,
  parseConfig,
  parseProfiles,
  type Package,
} from "./extension-catalog.ts";
import { Runtime } from "./extension-runtime.ts";
import { tool } from "./tool.ts";
import type { Approvals } from "./approvals.ts";

interface Change {
  action: unknown;
  id?: string;
  revision?: string;
  config?: unknown;
  profiles?: unknown;
}

export class Extensions {
  private db: Store;
  private refresh: () => void;
  private packages = new Map<string, Package>();
  private live = new Map<string, Runtime>();
  private errors = new Map<string, string>();
  private queue = Promise.resolve();
  warnings: string[] = [];

  constructor(db: Store, refresh: () => void) {
    this.db = db;
    this.refresh = refresh;
  }
  private setting(p: Package): ExtensionSetting {
    const spec = p.spec;
    return (
      this.db.get("extensions", spec.id, true) ?? {
        id: spec.id,
        enabled: spec.source === "builtin",
        profiles: spec.available,
        config: spec.defaults,
        revision: p.revision,
      }
    );
  }
  allowed(id: string, s: Session) {
    const p = this.packages.get(id);
    return !!p && appliesTo(this.setting(p), s.profile);
  }
  list(prepareReload = false): ExtensionInfo[] {
    return Array.from(this.packages.values(), (p) => {
      const saved = this.setting(p);
      const rt = this.live.get(saved.id);
      const running =
        saved.enabled && (p.spec.source === "builtin" || (!!rt && !rt.failure));
      const error =
        p.error || this.errors.get(saved.id) || rt?.failure?.message;
      const changed = saved.revision !== p.revision;
      const info = {
        ...p.spec,
        ...saved,
        revision: p.revision,
        running,
        changed,
        error,
      };
      if (changed && !p.error && (!running || prepareReload)) {
        info.profiles = saved.profiles.filter((x) =>
          p.spec.available.includes(x),
        );
        if (!info.profiles.length) info.profiles = p.spec.available;
        info.config = { ...p.spec.defaults };
        for (const key of Object.keys(info.config)) {
          if (typeof saved.config[key] === typeof info.config[key])
            info.config[key] = saved.config[key];
        }
      }
      return {
        ...info,
        tools:
          running && rt
            ? rt.registrations.tools.map((t) => toolName(saved.id, t.name))
            : [],
        commands: running && rt ? rt.registrations.commands : [],
      };
    });
  }
  private async scan(startup = false) {
    const { packages, warnings } = discover(this.db);
    this.packages = packages;
    this.warnings = warnings;
    for (const [id, rt] of this.live) {
      if (packages.has(id)) continue;
      this.live.delete(id);
      await rt.stop();
    }
    for (const saved of this.db.all("extensions")) {
      const p = packages.get(saved.id);
      if (!p) {
        if (saved.enabled)
          this.db.put("extensions", { ...saved, enabled: false });
        this.errors.delete(saved.id);
        continue;
      }
      if (
        startup &&
        saved.enabled &&
        p.entry &&
        saved.revision === p.revision
      ) {
        try {
          await this.activate(p, saved);
        } catch (e) {
          this.errors.set(saved.id, String(e).slice(0, 500));
        }
      }
    }
  }
  async start() {
    try {
      await this.scan(true);
    } catch (e) {
      this.warnings = [String(e)];
    }
  }
  private async activate(p: Package, saved: ExtensionSetting) {
    const id = saved.id;
    const next = await new Runtime(
      { id, config: saved.config, entry: p.entry },
      this.refresh,
    ).start();
    const previous = this.live.get(id);
    try {
      this.db.put("extensions", saved);
    } catch (e) {
      await next.stop();
      throw e;
    }
    this.live.set(id, next);
    await previous?.stop();
  }
  change(input: Change, signal?: AbortSignal) {
    const result = this.queue.then(async () => {
      signal?.throwIfAborted();
      await this.apply(input, signal);
    });
    this.queue = result.catch(() => {});
    return result.finally(this.refresh);
  }
  private async apply(input: Change, signal?: AbortSignal) {
    const { id, action } = input;
    if (action === "scan") return this.scan();
    check(
      ["enable", "disable", "reload", "configure"].includes(String(action)) &&
        typeof action === "string",
      "未知插件操作",
    );
    const p = this.packages.get(id);
    check(p, "未找到插件，请重新扫描");
    const saved = this.setting(p);
    if (action === "disable") {
      this.db.put("extensions", { ...saved, enabled: false });
      this.errors.delete(id);
      const old = this.live.get(id);
      this.live.delete(id);
      return old?.stop();
    }
    check(!p.error, p.error);
    check(input.revision === p.revision, "版本已变化，请重新扫描并确认");
    if (p.entry) {
      const disk = discover(this.db).packages.get(id);
      check(disk?.revision === p.revision, "磁盘文件已变化，请重新扫描并确认");
    }
    if (action === "reload")
      check(saved.enabled && p.entry, "请先启用本地插件");
    if (action === "configure" && saved.enabled)
      check(saved.revision === p.revision, "请先重新加载更新后的插件");
    const current = this.list(true).find((x) => x.id === id);
    const next: ExtensionSetting = {
      id,
      revision: p.revision,
      enabled: action === "enable" || saved.enabled,
      profiles: parseProfiles(
        input.profiles ?? current.profiles,
        p.spec.available,
      ),
      config: parseConfig(input.config ?? current.config, p.spec.defaults),
    };
    signal?.throwIfAborted();
    try {
      if (next.enabled && p.entry) await this.activate(p, next);
      else this.db.put("extensions", next);
      this.errors.delete(id);
    } catch (e) {
      this.errors.set(id, String(e).slice(0, 500));
      throw e;
    }
  }
  private active(s: Session) {
    if (!hasExtensionAccess(s)) return [];
    return [...this.live].filter(
      ([id, rt]) => !rt.failure && this.allowed(id, s),
    );
  }
  prompts(s: Session) {
    return this.active(s).flatMap(([, rt]) => rt.registrations.prompts);
  }
  tools(approvals: Pick<Approvals, "ask">, s: Session, workspace: string) {
    return this.active(s).flatMap(([id, rt]) =>
      rt.registrations.tools.map((spec) => {
        const name = toolName(id, spec.name);
        const valid = () =>
          check(
            this.live.get(id) === rt && !rt.failure && this.allowed(id, s),
            "插件已停用或更新，请在下一轮重试",
          );
        return tool(
          name,
          spec.description,
          spec.parameters,
          async (args, signal) => {
            valid();
            await approvals.ask(
              s,
              "插件工具 · " + name,
              JSON.stringify(args, null, 2),
              signal,
            );
            valid();
            return rt.call(spec.name, args, {
              workspace,
              session: s.id,
              profile: s.profile ?? "standard",
              signal,
            });
          },
        );
      }),
    );
  }
  async shutdown() {
    await this.queue;
    await Promise.all([...this.live.values()].map((rt) => rt.stop()));
    this.live.clear();
  }
}
function toolName(id: string, name: string) {
  return "pi__" + id + "__" + name;
}
