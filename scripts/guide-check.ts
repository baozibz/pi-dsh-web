import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { strFromU8, unzipSync } from "fflate";

const read = (file: string) =>
  readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const download =
  "https://raw.githubusercontent.com/baozibz/pi-dsh-web/main/docs/guide.zip";

function localPath(base: string, link: string) {
  const path = resolve(dirname(base), link);
  const name = relative(".", path).replaceAll("\\", "/");
  assert.ok(
    name &&
      !name.startsWith("../") &&
      !name.includes(":") &&
      (name === ".env.example" || !name.startsWith(".env")) &&
      statSync(path).isFile(),
    link,
  );
  return path;
}

function checkMarkdown(file: string, body: string) {
  assert.doesNotMatch(body, /私有仓库|已获仓库权限/);
  const links = Array.from(body.matchAll(/\]\(([^)]+)\)/g), (m) => m[1]);
  for (const url of links) {
    if (url.endsWith("guide.zip"))
      assert.equal(url, download, "ZIP 必须直链原文件，不能指向 GitHub 预览");
    if (/^https?:\/\//.test(url)) continue;
    const [path, anchor] = url.split("#");
    const target = path ? localPath(file, path) : file;
    if (!anchor) continue;
    const content = read(target);
    const range = /^L(\d+)(?:-L(\d+))?$/.exec(anchor);
    if (range) {
      assert.ok(
        Number(range[1]) > 0 &&
          Number(range[2] || range[1]) <= content.split("\n").length,
        url,
      );
      continue;
    }
    const headings = Array.from(content.matchAll(/^#{1,6} (.+)$/gm), (m) =>
      m[1].toLowerCase().replace(/\s/g, "-"),
    );
    assert.ok(
      headings.includes(anchor) || content.includes('id="' + anchor + '"'),
      file + " → " + url,
    );
  }
  return links.length;
}

export function checkLinks(blob: string, markdown: string) {
  const page = read("docs/index.html");
  const archive = unzipSync(readFileSync("docs/guide.zip"));
  const index = JSON.parse(strFromU8(archive["agent-map.json"]));
  assert.ok(blob.endsWith("/" + index.revision));
  assert.ok(Array.isArray(index.references) && index.references.length > 0);
  const overview = read("README.md");
  assert.ok(
    overview.includes(index.references.length + " 处源码定位") &&
      overview.includes("/commit/" + index.revision),
    "请同步 README.md 中的源码定位数量和版本",
  );
  const ids = new Set<string>();
  for (const [, id] of page.matchAll(/\sid="([^"]+)"/g)) {
    assert.ok(!ids.has(id), "章节锚点重复 " + id);
    ids.add(id);
  }
  const targets = Array.from(page.matchAll(/href="#([^"]+)"/g), (m) => m[1]);
  for (const anchor of targets)
    assert.ok(ids.has(anchor), "无法跳转到 #" + anchor);
  for (const { path, start, end, needle, url } of index.references) {
    const lines = read(localPath("guide.json", path)).split("\n");
    assert.ok(
      start > 0 &&
        end >= start &&
        end <= lines.length &&
        lines
          .slice(start - 1, end)
          .join("\n")
          .includes(needle),
      path + "#L" + start + " 已变动，请核对源码",
    );
    assert.equal(url, blob + "/" + path + "#L" + start + "-L" + end);
    assert.ok(
      page.includes('href="' + url + '"') &&
        markdown.includes("](" + url + ")"),
      "缺少源码链接 " + url,
    );
  }
  const count = [
    "README.md",
    "docs/README.md",
    "CORE-AUDIT.md",
    "FEATURES.md",
    "ARCHITECTURE.md",
  ].reduce((n, f) => n + checkMarkdown(f, read(f)), 0);
  console.log(
    index.references.length +
      " source locations · " +
      targets.length +
      " HTML anchors · " +
      count +
      " Markdown links (local targets and download URLs checked)",
  );
}
