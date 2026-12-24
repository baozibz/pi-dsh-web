import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { secure } from "./store.ts";
import { env } from "./process.ts";

export type Snapshot = Map<string, string>;
export interface Delta {
  path: string;
  status: "added" | "modified" | "deleted" | "clean";
}

export async function snapshot(root: string): Promise<Snapshot | undefined> {
  if (!existsSync(join(root, ".git"))) return;
  try {
    const { stdout } = await promisify(execFile)(
      "git",
      [
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        "status",
        "--porcelain=v1",
        "-z",
        "--no-renames",
        "--untracked-files=all",
        "--ignore-submodules=all",
        "--",
        ".",
      ],
      {
        cwd: root,
        windowsHide: true,
        env: env(),
        timeout: 4000,
        maxBuffer: 1000000,
      },
    );
    const files: Snapshot = new Map();
    for (const entry of stdout.split("\0")) {
      if (!entry) continue;
      if (files.size >= 2000) return;
      const path = entry.slice(3);
      try {
        const absolute = secure(root, path);
        const stat = statSync(absolute, {
          throwIfNoEntry: false,
          bigint: true,
        });
        if (stat && !stat.isFile()) continue;
        files.set(
          path,
          entry.slice(0, 2) +
            "|" +
            (stat ? stat.size + "/" + stat.mtimeNs : "deleted"),
        );
      } catch {}
    }
    return files;
  } catch {
    return;
  }
}
export function compare(before?: Snapshot, after?: Snapshot): Delta[] {
  if (!before || !after) return [];
  const changes: Delta[] = [];
  for (const path of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(path),
      now = after.get(path);
    if (old === now) continue;
    const status = !now
      ? old?.startsWith("??")
        ? "deleted"
        : "clean"
      : now.endsWith("|deleted")
        ? "deleted"
        : !old && /^(\?\?|A)/.test(now)
          ? "added"
          : "modified";
    changes.push({ path, status });
  }
  return changes;
}
