import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

const script =
  process.env.REPO_GUIDE_BUILDER ||
  join(homedir(), ".codex", "skills", "repo-guide", "scripts", "build.py");
const python =
  process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
const args = ["-X", "utf8", script, "guide.json", ".", "docs"];
execFileSync(python, [...args, "--check"], { stdio: "inherit" });
execFileSync(python, args, { stdio: "inherit" });
await import("./guide-markdown.ts");
