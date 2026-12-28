import {
  readdirSync,
  readFileSync,
  lstatSync,
  existsSync,
  mkdirSync,
  realpathSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import type { Config, ExtensionSpec } from "../shared/extensions.ts";
import { validProfile, type Profile } from "../shared/catalog.ts";
import { check, required, inside, type Store } from "./store.ts";
import { builtins } from "./builtins.ts";

export interface Package {
  spec: ExtensionSpec;
  revision: string;
  entry?: string;
  error?: string;
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
export function parseConfig(value: unknown, defaults?: Config): Config {
  check(
    record(value) && Object.keys(value).length <= 24,
    "插件配置应为对象，最多 24 项",
  );
  const result: Config = { ...defaults };
  for (const [key, v] of Object.entries(value)) {
    check(
      /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(key) &&
        key !== "constructor" &&
        (typeof v === "boolean" ||
          (typeof v === "string" && v.length <= 2000) ||
          (typeof v === "number" && Number.isFinite(v))),
      "插件配置项无效 " + key,
    );
    if (defaults)
      check(
        Object.hasOwn(defaults, key) && typeof defaults[key] === typeof v,
        "未知配置项或类型不符 " + key,
      );
    result[key] = v;
  }
  return result;
}
export function parseProfiles(value: unknown, available: Profile[]): Profile[] {
  check(
    Array.isArray(value) &&
      value.length > 0 &&
      value.every((p) => validProfile(p) && available.includes(p)),
    "请选择支持的模式",
  );
  return [...new Set<Profile>(value)];
}
function load(path: string, id: string, source: "local" | "bundled"): Package {
  const file = (name: string, max: number) => {
    const full = join(path, name);
    const stat = lstatSync(full);
    check(stat.isFile() && stat.size <= max, "无效文件或文件过大 " + name);
    return readFileSync(full);
  };
  const manifest = file("plugin.json", 32768);
  const m: unknown = JSON.parse(manifest.toString("utf8"));
  check(record(m) && m.id === id, "plugin.json 的 id 需与目录名相同");
  const entry = m.entry ?? "index.ts";
  check(
    entry === "index.ts" || entry === "index.mjs",
    "入口仅支持 index.ts 或 index.mjs",
  );
  const code = file(entry, 1048576);
  const available: Profile[] = ["standard", "batch", "extensions"];
  const spec: ExtensionSpec = {
    id,
    source,
    name: required(m.name, 60),
    version: required(m.version, 40),
    description: required(m.description, 400),
    defaults: parseConfig(m.config ?? {}),
    available: parseProfiles(m.profiles ?? available, available),
  };
  const revision = createHash("sha256")
    .update(manifest)
    .update("\0")
    .update(code)
    .digest("hex");
  return { spec, revision, entry: pathToFileURL(join(path, entry)).href };
}

export function validExtensionId(id: unknown): id is string {
  return typeof id === "string" && /^[a-z][a-z0-9-]{0,23}$/.test(id);
}
export function localExtensions(data: string, workspace: string) {
  const root = existsSync(workspace) ? realpathSync(workspace) : workspace;
  const local = join(data, "extensions");
  check(!inside(root, local), "插件目录不能位于工作区内");
  mkdirSync(local, { recursive: true, mode: 0o700 });
  check(
    !lstatSync(local).isSymbolicLink() && !inside(root, realpathSync(local)),
    "插件目录不能指向工作区或符号链接",
  );
  return local;
}
export function discover(db: Store) {
  const packages = new Map<string, Package>();
  for (const { create, ...spec } of builtins)
    packages.set(spec.id, { spec, revision: "builtin" });
  const roots = {
    bundled: fileURLToPath(new URL("./extensions/", import.meta.url)),
    local: join(db.data, "extensions"),
  };
  const warnings: string[] = [];
  for (const source of ["bundled", "local"] as const) {
    const root = roots[source];
    let folders;
    try {
      if (source === "local") localExtensions(db.data, db.root);
      if (!existsSync(root)) continue;
      folders = readdirSync(root, { withFileTypes: true });
    } catch (e) {
      warnings.push("无法读取插件目录 " + source + " · " + String(e));
      continue;
    }
    for (const dir of folders) {
      const id = dir.name;
      if (!dir.isDirectory() || id.startsWith(".")) continue;
      if (!validExtensionId(id) || packages.has(id)) {
        warnings.push("忽略重复或无效目录 " + id);
        continue;
      }
      try {
        packages.set(id, load(resolve(root, id), id, source));
      } catch (e) {
        packages.set(id, {
          spec: {
            id,
            name: id,
            source,
            version: "",
            description: "无法读取插件",
            defaults: {},
            available: [],
          },
          revision: "",
          error: String(e).slice(0, 500),
        });
      }
    }
  }
  return { packages, warnings };
}
