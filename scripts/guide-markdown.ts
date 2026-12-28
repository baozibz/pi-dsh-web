import { readFileSync, writeFileSync } from "node:fs";

import { illustrate, type Figure } from "./guide-figures.ts";
import { checkLinks } from "./guide-check.ts";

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
  | { panel: [Record<string, string[]>, [string, string, string][][]] }
  | { tip: string }
  | { verified: string }
  | { warn: string };
type Chapter = {
  title: string;
  id: string;
  group: string;
  blocks: Block[];
  figures?: Figure[];
};
const g = JSON.parse(readFileSync("guide.json", "utf8")) as {
  title: string;
  version: string;
  blob: string;
  intro: string;
  audience: string;
  scope: string;
  chapters: Chapter[];
};
const check = process.argv.includes("--check");
const pictures = illustrate(g, check);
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
  if ("panel" in x) {
    const axes = Object.entries(x.panel[0]);
    const inputs = axes.reduce<string[][]>(
      (prev, [, opts]) =>
        prev.flatMap((selection) =>
          opts.map((option) => [...selection, option]),
        ),
      [[]],
    );
    return table([
      [...axes.map(([label]) => label), "结果", "原因"],
      ...x.panel[1].flatMap((row, i) =>
        row.map(([title, result, detail]) => [
          ...inputs[i],
          title + " · " + result,
          detail,
        ]),
      ),
    ]);
  }
  if ("graph" in x) {
    const nodes = x.graph[0].flat();
    const id = (key: string) => "N" + nodes.findIndex(([name]) => name === key);
    return [
      "```mermaid",
      "flowchart LR",
      ...nodes.map(
        ([name, label]) =>
          "  " + id(name) + '["' + label.replaceAll('"', "#quot;") + '"]',
      ),
      ...x.graph[1].map(([from, to]) => "  " + id(from) + " --> " + id(to)),
      "```",
      "",
      nodes
        .map(([, label, chapter]) => "[" + label + "](#" + chapter + ")")
        .join(" · "),
    ].join("\n");
  }
  throw Error("未识别的文档块");
}
const text =
  [
    "# Pi DSH Web 图解手册",
    g.intro,
    "[架构图解](../ARCHITECTURE.md) · [六页图册 PDF](architecture.pdf) · [项目首页](../README.md) · [核心差异](../CORE-AUDIT.md) · [功能对照](../FEATURES.md) · [下载 ZIP 原文件](https://raw.githubusercontent.com/baozibz/pi-dsh-web/main/docs/guide.zip) · [导读源文件](../guide.json)",
    "## 从这里开始",
    "本页包含全部章节，直接向下阅读即可。想放大截图、搜索或操作示例，请在工作台点「更多 → 使用文档」。首页的「保存单页」会下载可独立打开的 HTML。",
    "遇到「未知文件格式（guide.zip）」时，可直接读本页，也可以按[离线阅读与下载排查](#docs)保存文件。ZIP 需要先解压，再用浏览器打开其中的 index.html。",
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
      ...c.blocks.flatMap((item) => {
        const fig =
          typeof item === "object" &&
          "h3" in item &&
          c.figures?.find((f) => f.heading === item.h3);
        return fig ? [block(item), pictures.get(fig)] : [block(item)];
      }),
      "[回到目录](#从这里开始)",
    ]),
  ].join("\n\n") + "\n";
if (check) {
  if (readFileSync("docs/README.md", "utf8").replaceAll("\r\n", "\n") !== text)
    throw Error("文字版与导读不同步，请执行 npm run docs:markdown");
  checkLinks(g.blob, text);
} else writeFileSync("docs/README.md", text);
console.log(g.chapters.length + " chapters · " + text.length + " characters");
