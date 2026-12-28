import { readFileSync, writeFileSync } from "node:fs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import assert from "node:assert/strict";
import { diagrams, size, writeDiagrams } from "./guide-diagrams.ts";

export type Figure = {
  heading: string;
  image: string;
  alt: string;
  caption: string;
  width: number;
  diagram?: boolean;
};
type IllustratedChapter = {
  id: string;
  blocks: unknown[];
  figures?: Figure[];
};

const css = `
.guide-shot{margin:1.2rem 0 1.7rem;break-inside:avoid}
.guide-shot button{display:block;padding:0;max-width:100%;margin:auto;position:relative;cursor:zoom-in;background:white;overflow:hidden;border-radius:12px;border:1px solid var(--line);box-shadow:0 5px 18px #14286010}
.guide-shot img{display:block;width:100%;height:auto}
.guide-shot figcaption{font-size:14px;margin:.85rem auto 0;max-width:62ch;color:var(--text);line-height:1.75}
.guide-shot strong{color:var(--brand);margin-right:.7em}
#zoom{width:fit-content;max-width:96vw;max-height:94dvh;margin:auto;padding:8px}
#zoom form{justify-content:space-between;align-items:center;padding:2px 5px 10px;font-size:14px}
#zoom div{max-width:90vw;max-height:78dvh;overflow:auto;overscroll-behavior:contain}
#zoom img{display:block;max-width:100%;height:auto;cursor:zoom-in}
#zoom img.full{max-width:none;cursor:zoom-out}
`;
// Keep one script element so the authenticated reader can apply its CSP nonce.
const zoom = `
<dialog id="zoom" aria-label="查看原图"><form method="dialog"><span>点图切换原始大小</span><button>关闭</button></form><div><img alt=""></div></dialog>
<script>
{
 const zoom = document.getElementById('zoom'), large = zoom.querySelector('img');
 for (const button of document.querySelectorAll('.guide-shot button')) {
   button.onclick = () => {
     const image = button.querySelector('img');
     large.src = image.src;
     large.alt = image.alt;
     large.classList.remove('full');
     zoom.showModal();
     large.parentElement.scrollTo(0,0);
   };
 }
 large.onclick = () => large.classList.toggle('full');
 zoom.onclick = event => { if (event.target === zoom) zoom.close(); };
}
`;
function escape(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
export function illustrate(
  guide: { chapters: IllustratedChapter[] },
  check: boolean,
) {
  const zip = unzipSync(readFileSync("docs/guide.zip"));
  // A stale HTML export must not be paired with a newly generated Markdown file.
  assert.deepEqual(
    JSON.parse(strFromU8(zip["guide.json"])),
    guide,
    "请先用 repo-guide 重新构建导读",
  );
  let page = readFileSync("docs/index.html", "utf8").replaceAll("\r\n", "\n");
  assert.equal(
    strFromU8(zip["index.html"]).replaceAll("\r\n", "\n"),
    page,
    "离线 ZIP 中的网页与本地网页不一致",
  );
  writeDiagrams(check);
  const used = new Set<string>();
  let screenshots = 0;
  const ready = page.includes('<dialog id="zoom"');
  const markdown = new Map<Figure, string>();
  for (const chapter of guide.chapters) {
    const headings = chapter.blocks.flatMap((b) =>
      b && typeof b === "object" && "h3" in b ? [b.h3] : [],
    );
    for (const fig of chapter.figures || []) {
      assert.match(fig.image, /^[a-z0-9-]+$/);
      const index = headings.indexOf(fig.heading);
      assert.ok(
        index >= 0 && headings.lastIndexOf(fig.heading) === index,
        fig.heading,
      );
      const anchor = '<h3 id="s-' + chapter.id + "-" + (index + 1) + '">';
      const heading = page.indexOf(anchor);
      assert.ok(heading >= 0, anchor);
      const pos = page.indexOf("</h3>", heading) + 5;
      const path = fig.diagram
        ? "assets/architecture/" + fig.image + ".svg"
        : "assets/guide/" + fig.image + ".png";
      if (fig.diagram) {
        assert.ok(
          Object.hasOwn(diagrams, fig.image) && !used.has(fig.image),
          "未定义或重复使用的架构图 " + fig.image,
        );
        used.add(fig.image);
      }
      const bytes = readFileSync(path);
      if (!fig.diagram) assert.equal(bytes.toString("ascii", 1, 4), "PNG");
      const mime = fig.diagram ? "svg+xml" : "png";
      const number = fig.diagram
        ? "架构图 " +
          String(Object.keys(diagrams).indexOf(fig.image) + 1).padStart(2, "0")
        : "图 " + ++screenshots;
      markdown.set(
        fig,
        "![" +
          fig.alt +
          "](../" +
          path +
          ")\n\n**" +
          number +
          "**　" +
          fig.caption,
      );
      const html =
        '<figure class="guide-shot"><button type="button" style="width:' +
        fig.width +
        'px" aria-label="放大' +
        number +
        '"><img width="' +
        (fig.diagram ? size.width : bytes.readUInt32BE(16)) +
        '" height="' +
        (fig.diagram ? size.height : bytes.readUInt32BE(20)) +
        '" alt="' +
        escape(fig.alt) +
        '" src="data:image/' +
        mime +
        ";base64," +
        bytes.toString("base64") +
        '"></button><figcaption><strong>' +
        number +
        "</strong>" +
        escape(fig.caption) +
        "</figcaption></figure>";
      if (check || ready) {
        assert.ok(
          page.startsWith(html, pos),
          "配图不同步，请运行 npm run docs:build，检查 " + fig.image,
        );
      } else page = page.slice(0, pos) + html + page.slice(pos);
    }
  }
  assert.equal(used.size, Object.keys(diagrams).length, "手册未收录全部架构图");
  if (markdown.size && !ready) {
    assert.ok(
      !check && page.includes("<script>") && page.includes("</style>"),
      "缺少图解阅读器",
    );
    page = page
      .replace("</style>", css + "</style>")
      .replace("<script>", zoom)
      .replaceAll("上游文件 ↗", "项目源码 ↗")
      .replace(
        "</head>",
        `<noscript><style>
        #find,#mode,#menu,#side,.toc,.copy,.menus,.pager,.guide-shot button::after{display:none!important}
        #layout,#reader,.chapter,.answers{display:block!important}
        .guide-shot button,.guide-shot img{cursor:default}
      </style></noscript></head>`,
      );
    zip["index.html"] = strToU8(page);
    const data = zipSync(zip, { mtime: new Date(2020, 0, 1), level: 9 });
    writeFileSync("docs/index.html", page);
    writeFileSync("docs/guide.zip", data);
  }
  console.log(markdown.size + " illustrations");
  return markdown;
}
