import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { launch } from "./harness.ts";
import type { State } from "../shared/types.ts";

test("scaffold is installable without editing the host and refuses collisions or traversal", async (t) => {
  const app = await launch();
  t.after(() => app.close());
  const create = (id: string) =>
    spawnSync(process.execPath, ["server/new-extension.ts", id], {
      windowsHide: true,
      encoding: "utf8",
      env: {
        ...process.env,
        PI_DATA: join(app.dir, "data"),
        PI_WORKSPACE: app.root,
      },
    });
  const first = create("my-count");
  assert.equal(first.status, 0, first.stderr);
  for (const id of ["my-count", "../bad", "shell", "textstats"])
    assert.notEqual(create(id).status, 0);
  await app.api("extension", { action: "scan" });
  const find = async () =>
    ((await app.api("state")) as State).extensions.find(
      (p) => p.id === "my-count",
    );
  const p = await find();
  assert.equal(p.running, false);
  await app.api("extension", {
    action: "enable",
    id: p.id,
    revision: p.revision,
  });
  assert.deepEqual((await find()).tools, ["pi__my-count__count"]);
});

async function fixture(t: import("node:test").TestContext) {
  let app = await launch();
  t.after(() => app.close());
  const data = join(app.dir, "data");
  const folder = join(data, "extensions", "report");
  const marker = join(app.dir, "activations.txt");
  const manifest = {
    id: "report",
    name: "Report",
    description: "Example",
    version: "1.0",
    config: { title: "sample", size: 4 },
  };
  const entry = join(folder, "index.ts");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "plugin.json"), JSON.stringify(manifest));
  const code = (version: string) => `
 import {appendFileSync} from "node:fs";
 const log=(s:string)=>appendFileSync(${JSON.stringify(marker)},s);
 log("import");
 export default function activate(ctx){
   if(ctx.config.size<0)throw Error("bad size");
   ctx.onDispose(()=>log("stop"));
   ctx.command({name:"show",title:ctx.config.title,prompt:"${version}"});
   ctx.tool({name:"echo",description:"test echo",parameters:{}},()=>"${version}");
 }
 `;
  writeFileSync(entry, code("one"));
  const scan = () => app.api("extension", { action: "scan" });
  const info = async () =>
    ((await app.api("state")) as State).extensions.find(
      (p) => p.id === "report",
    );
  const change = async (action: string, extra = {}) =>
    app.api("extension", {
      action,
      id: "report",
      revision: (await info()).revision,
      ...extra,
    });
  const restart = async () => {
    await app.close();
    app = await launch({ PI_DATA: data });
  };
  const log = () => (existsSync(marker) ? readFileSync(marker, "utf8") : "");
  return { info, scan, change, restart, folder, entry, code, log, app };
}
test("local TypeScript package scans without evaluation, changes atomically, and releases the old runtime", async (t) => {
  const { info, scan, change, folder, entry, code, log } = await fixture(t);
  assert.equal(await info(), undefined);
  await scan();
  assert.equal(log(), "");
  assert.equal((await info()).running, false);
  await assert.rejects(
    change("enable", { config: { unknown: true } }),
    /未知配置/,
  );
  await assert.rejects(change("enable", { config: { size: "4" } }), /类型/);
  await change("configure", { config: { title: "My report" } });
  assert.equal(log(), "");
  await change("enable");
  assert.deepEqual((await info()).tools, ["pi__report__echo"]);
  assert.equal((await info()).commands[0].title, "My report");
  await assert.rejects(
    change("configure", { config: { size: -1 } }),
    /bad size/,
  );
  assert.equal((await info()).config.size, 4);
  assert.equal((await info()).running, true);
  const originalProfiles = (await info()).profiles;
  const manifest = join(folder, "plugin.json");
  writeFileSync(
    manifest,
    JSON.stringify({
      ...JSON.parse(readFileSync(manifest, "utf8")),
      profiles: ["batch"],
    }),
  );
  writeFileSync(entry, "throw Error('bad version')");
  await assert.rejects(change("reload"), /重新扫描/);
  await scan();
  assert.equal((await info()).changed, true);
  await assert.rejects(change("reload"), /bad version/);
  assert.deepEqual((await info()).profiles, originalProfiles);
  assert.equal((await info()).commands[0].prompt, "one");
  assert.match((await info()).error, /bad version/);
  writeFileSync(entry, code("two"));
  await scan();
  await change("reload");
  assert.deepEqual((await info()).profiles, ["batch"]);
  assert.equal((await info()).commands[0].prompt, "two");
  assert.equal((await info()).error, undefined);
  assert.equal(log(), "importimportimportstop");
  await change("disable");
  assert.equal(log(), "importimportimportstopstop");
  assert.deepEqual((await info()).tools, []);
  await change("enable");
  renameSync(folder, join(folder, "..", ".removed"));
  await scan();
  assert.equal(await info(), undefined);
  assert.ok(log().endsWith("importstop"));
});
test("restart restores trusted revisions only, and malformed packages or worker exits leave the app usable", async (t) => {
  const { info, scan, change, restart, code, entry, log, folder } =
    await fixture(t);
  await scan();
  await change("enable", {
    profiles: ["batch"],
    config: { title: "Persistent" },
  });
  await restart();
  assert.equal((await info()).running, true);
  assert.deepEqual((await info()).profiles, ["batch"]);
  assert.equal((await info()).commands[0].title, "Persistent");
  writeFileSync(entry, code("unapproved"));
  const before = log();
  await restart();
  assert.equal((await info()).changed, true);
  assert.equal((await info()).running, false);
  assert.equal(log().replaceAll("stop", ""), before.replaceAll("stop", ""));
  await change("reload");
  assert.equal((await info()).commands[0].prompt, "unapproved");
  await change("disable");
  await restart();
  assert.equal((await info()).enabled, false);
  writeFileSync(entry, "process.exit(23)");
  await scan();
  await assert.rejects(change("enable"), /23/);
  assert.equal((await info()).running, false);
  writeFileSync(
    join(folder, "plugin.json"),
    JSON.stringify({ id: "report", entry: "../other.ts" }),
  );
  await scan();
  assert.match((await info()).error, /入口/);
  await assert.rejects(change("enable"), /入口/);
});
