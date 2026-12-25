import { readFileSync, writeFileSync } from "node:fs";

type Source = [string, number, number, string];
type Block =
  | string
  | { h3: string }
  | { source: Source }
  | { code: [string, string] }
  | { table: string[][] }
  | { trace: [string, string, string, Source][] }
  | { flow: string[][] }
  | { links: string[][] }
  | { graph: [string[][][], string[][]] }
  | { tip: string }
  | { verified: string }
  | { warn: string };
type Chapter = { title: string; id: string; group: string; blocks: Block[] };
const g = JSON.parse(readFileSync("guide.json", "utf8")) as {
  title: string;
  version: string;
  blob: string;
  intro: string;
  audience: string;
  scope: string;
  chapters: Chapter[];
};
function source([file, from, to, word]: Source) {
  return (
    "[`" +
    file +
    "#L" +
    from +
    "–" +
    to +
    "`](" +
    g.blob +
    "/" +
    file +
    "#L" +
    from +
    "-L" +
    to +
    ") · `" +
    word +
    "`"
  );
}
function table(rows: string[][]) {
  const line = (cells: string[]) =>
    "| " + cells.map((c) => c.replaceAll("|", "\\|")).join(" | ") + " |";
  return [
    line(rows[0]),
    line(rows[0].map(() => "---")),
    ...rows.slice(1).map(line),
  ].join("\n");
}
function block(x: Block): string {
  if (typeof x === "string") return x;
  if ("h3" in x) return "### " + x.h3;
  if ("source" in x) return "源码见 " + source(x.source);
  if ("warn" in x) return "> **注意**　" + x.warn;
  if ("tip" in x) return "> **提示**　" + x.tip;
  if ("verified" in x) return "> **实测**　" + x.verified;
  if ("code" in x)
    return (
      "**" +
      x.code[0] +
      "**\n\n```" +
      (x.code[0].includes("PowerShell") ? "powershell" : "text") +
      "\n" +
      x.code[1] +
      "\n```"
    );
  if ("links" in x)
    return x.links
      .map(([label, url]) => "[" + label + "](" + url + ")")
      .join(" · ");
  if ("table" in x) return table(x.table);
  if ("trace" in x)
    return table([
      ["起点", "终点", "条件与变化", "源码"],
      ...x.trace.map(([a, b, n, s]) => [a, b, n, source(s)]),
    ]);
  if ("flow" in x)
    return x.flow
      .map(
        ([label, n, id], i) => i + 1 + ". [" + label + "](#" + id + ")　" + n,
      )
      .join("\n");
  if ("graph" in x) {
    const link = (name: string) =>
      "[" +
      name +
      "](#" +
      x.graph[0].flat().find((n) => n[0] === name)?.[2] +
      ")";
    return x.graph[1]
      .map(([a, b]) => "- " + link(a) + " → " + link(b))
      .join("\n");
  }
  throw Error("未识别的文档块");
}
const text =
  [
    "# Pi DSH Web 使用与实现手册",
    g.intro,
    "[项目首页](../README.md) · [功能对照](../FEATURES.md) · [离线版 ZIP](guide.zip) · [导读源文件](../guide.json)",
    "## 从这里开始",
    "本页包含全部章节，可在 GitHub 直接阅读。运行工作台后也可点击「更多 → 使用文档」。离线版需要先解压 guide.zip，用浏览器打开其中的 index.html。使用不执行脚本的预览器时，请直接读本页。",
    g.version + "　" + g.audience,
    g.scope,
    table([
      ["章节", "主题", "页面"],
      ...g.chapters.map((c, i) => [
        String(i + 1),
        c.group,
        "[" + c.title + "](#" + c.id + ")",
      ]),
    ]),
    ...g.chapters.flatMap((c, i) => [
      '<a id="' + c.id + '"></a>',
      "## " + (i + 1) + ". " + c.title,
      ...c.blocks.map(block),
      "[回到目录](#从这里开始)",
    ]),
  ].join("\n\n") + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync("docs/README.md", "utf8").replaceAll("\r\n", "\n") !== text)
    throw Error("文字版与导读不同步，请执行 npm run docs:markdown");
} else writeFileSync("docs/README.md", text);
console.log(g.chapters.length + " chapters · " + text.length + " characters");
