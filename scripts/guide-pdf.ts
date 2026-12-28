import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { diagrams, size, writeDiagrams } from "./guide-diagrams.ts";

writeDiagrams(false);
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({ viewport: size, offline: true });
  const pages: string[] = [];
  const failures: string[] = [];
  for (const [name, svg] of Object.entries(diagrams)) {
    // SVG marker names must stay local to their own page when printed together.
    const inline = svg
      .replaceAll("arrow-", name + "-arrow-")
      .replaceAll('id="title"', 'id="' + name + '-title"')
      .replaceAll('id="desc"', 'id="' + name + '-desc"')
      .replace(
        'aria-labelledby="title desc"',
        'aria-labelledby="' + name + "-title " + name + '-desc"',
      );
    await page.setContent(
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body style="margin:0">' +
        inline +
        "</body></html>",
    );
    const overflow = await page.evaluate(async () => {
      await document.fonts.ready;
      const svg = document.querySelector("svg");
      return [...svg.querySelectorAll("text")].flatMap((node) => {
        const bounds = node.getBBox();
        const limit = Number(node.dataset.width);
        if (
          bounds.x < 0 ||
          bounds.y < 0 ||
          bounds.x + bounds.width > svg.viewBox.baseVal.width ||
          bounds.y + bounds.height > svg.viewBox.baseVal.height ||
          (limit && bounds.width > limit + 1)
        )
          return [
            node.textContent +
              " (" +
              Math.ceil(bounds.width) +
              " / " +
              limit +
              ")",
          ];
        return [];
      });
    });
    failures.push(...overflow.map((s) => name + " · " + s));
    pages.push("<section>" + inline + "</section>");
  }
  assert.deepEqual(failures, [], "架构图文字超出预留空间");
  await page.setContent(
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>Pi DSH Web · 架构图册</title><style>@page{size:' +
      size.width +
      "px " +
      size.height +
      "px;margin:0}body{margin:0;print-color-adjust:exact}section+section{break-before:page}svg{display:block}</style></head><body>" +
      pages.join("") +
      "</body></html>",
  );
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: "docs/architecture.pdf",
    printBackground: true,
    preferCSSPageSize: true,
    tagged: true,
  });
  console.log("docs/architecture.pdf · " + pages.length + " pages");
} finally {
  await browser.close();
}
