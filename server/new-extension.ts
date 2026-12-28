import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { check } from "./store.ts";
import { builtins } from "./builtins.ts";
import { validExtensionId, localExtensions } from "./extension-catalog.ts";

const id = process.argv[2];
check(
  validExtensionId(id),
  "请提供 1–24 位小写字母、数字或短横线组成的 ID，首位为字母",
);
const bundled = fileURLToPath(new URL("./extensions/", import.meta.url));
check(
  !builtins.some((x) => x.id === id) && !existsSync(join(bundled, id)),
  "该插件 ID 已保留",
);
const data = resolve(process.env.PI_DATA || ".data");
const workspace = resolve(process.env.PI_WORKSPACE || ".workspace");
const local = localExtensions(data, workspace);
const dest = join(local, id);
const example = join(bundled, "textstats");
const spec = JSON.parse(readFileSync(join(example, "plugin.json"), "utf8"));
const types = fileURLToPath(
  new URL("../shared/extensions.ts", import.meta.url),
);
const path = relative(dest, types).split(sep).join("/");
const code = readFileSync(join(example, "index.ts"), "utf8").replace(
  '"../../../shared/extensions.ts"',
  JSON.stringify(
    path.startsWith(".") || path.includes(":") ? path : "./" + path,
  ),
);
const manifest = {
  ...spec,
  id,
  name: id,
  description: "本地文本统计示例，输入 /" + id + ".count 试用。",
  config: { ...spec.config, label: id },
};
check(!existsSync(dest), "插件目录已存在，不覆盖文件");
mkdirSync(dest, { mode: 0o700 });
writeFileSync(join(dest, "index.ts"), code, { flag: "wx" });
writeFileSync(
  join(dest, "plugin.json"),
  JSON.stringify(manifest, null, 2) + "\n",
  { flag: "wx" },
);
console.log("已创建 " + dest + "。请在插件 → 运行时插件中重新扫描并启用。");
