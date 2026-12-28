import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
export async function launch(options = {}) {
  for (let retries = 2; ; retries--) {
    try {
      return await start(options);
    } catch (error) {
      if (!retries || error.cause?.message !== "bad port") throw error;
    }
  }
}
async function start(options: object) {
  const dir = mkdtempSync(join(tmpdir(), "pi-web-")),
    root = join(dir, "workspace"),
    token = randomUUID();
  mkdirSync(root);
  writeFileSync(join(root, "note.txt"), "PI-" + randomUUID().slice(0, 8));
  const child = spawn(process.execPath, ["--use-env-proxy", "server/main.ts"], {
    windowsHide: true,
    env: {
      ...process.env,
      PI_DATA: join(dir, "data"),
      PI_WORKSPACE: root,
      PI_HOST: "127.0.0.1",
      PI_TOKEN: token,
      PI_API_KEY: "test",
      PI_CODEX_MODEL: "",
      PI_OPENCODE_BIN: "",
      PI_MODELS: "qwen2.5:7b",
      PI_BASE_URL: "http://127.0.0.1:11434/v1",
      PORT: "0",
      ...options,
    },
  });
  child.stderr.pipe(process.stderr);
  const url = await new Promise<string>((ok, fail) => {
    child.stdout.on("data", (d) => {
      const match = String(d).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) ok(match[0]);
    });
    child.on("exit", (code) => fail(Error("server exit " + code)));
  });
  // Windows can allocate a port that the Fetch standard blocks.
  try {
    const response = await fetch(url, { method: "HEAD" });
    await response.body?.cancel();
  } catch (error) {
    child.kill();
    throw error;
  }
  async function api(op: string, input = {}) {
    const res = await fetch(url + "/api/" + op, {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) throw Error(data.error);
    return data;
  }
  async function wait(
    id: string,
    until = (h: import("../shared/types.ts").History) =>
      h.session.status !== "running",
  ) {
    for (let n = 0; n < 900; n++) {
      const h = await api("history", { id });
      if (until(h)) return h;
      await sleep(200);
    }
    throw Error("run timeout");
  }
  async function close() {
    if (child.exitCode === null && child.signalCode === null) {
      const ended = once(child, "exit");
      child.kill();
      await ended;
    }
  }
  return { url, root, dir, api, wait, token, close };
}
