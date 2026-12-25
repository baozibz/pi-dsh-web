import type { ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const pages = new Map([
  ["/docs", "index.html"],
  ["/docs/", "index.html"],
  ["/docs/index.html", "index.html"],
  ["/docs/README.md", "README.md"],
  ["/docs/guide.zip", "guide.zip"],
]);
export function serveDocs(
  path: string,
  base: string,
  res: ServerResponse,
  authenticated: boolean,
) {
  const file = pages.get(path);
  if (!file) {
    res.statusCode = 404;
    res.end("Not found");
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (!authenticated) {
    res.statusCode = 401;
    res.end(
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>登录工作台</title><p>请先<a href="/">登录 Pi 工作台</a>，再从「更多 → 使用文档」打开导读。</p></html>',
    );
    return;
  }
  const data = readFileSync(join(base, "docs", file));
  if (file === "guide.zip") {
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", 'attachment; filename="guide.zip"');
    res.end(data);
    return;
  }
  if (file === "README.md") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end(data);
    return;
  }
  const nonce = randomBytes(20).toString("base64");
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
  );
  const html = data
    .toString("utf8")
    .replace("<script>", '<script nonce="' + nonce + '">')
    .replace(
      "<body>",
      '<body><noscript><p>浏览器未启用脚本。<a href="/docs/README.md">阅读完整文字版</a></p></noscript>',
    );
  res.end(html);
}
