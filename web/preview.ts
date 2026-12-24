import { unzipSync, strFromU8 } from "fflate";

export function bytes(data: string) {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}
export function extract(data: Uint8Array, match: RegExp) {
  let sum = 0;
  return unzipSync(data, {
    filter(entry) {
      if (!match.test(entry.name)) return false;
      sum += entry.originalSize;
      if (sum > 24 * 1024 * 1024) throw Error("解压数据超过 24 MB");
      return true;
    },
  });
}
function tags(node: Document | Element, name: string) {
  return [...node.getElementsByTagNameNS("*", name)];
}
export function office(data: string, ext: string) {
  const archive = extract(
    bytes(data),
    /^(word\/document|ppt\/slides\/slide\d+|xl\/sharedStrings|xl\/worksheets\/sheet\d+)\.xml$/,
  );
  const parse = (key: string) =>
    new DOMParser().parseFromString(strFromU8(archive[key]), "application/xml");
  const shared = archive["xl/sharedStrings.xml"]
    ? tags(parse("xl/sharedStrings.xml"), "si").map((s) => s.textContent)
    : [];
  const holder = document.createElement("section");
  holder.className = "preview";
  const keys = Object.keys(archive)
    .filter((k) => !k.includes("sharedStrings"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (!keys.length) throw Error("无可读取的文档内容");
  for (const [i, key] of keys.entries()) {
    const xml = parse(key);
    if (ext !== "docx") {
      const label = document.createElement("h3");
      label.textContent = (ext === "xlsx" ? "工作表 " : "幻灯片 ") + (i + 1);
      holder.append(label);
    }
    if (ext === "xlsx") {
      const table = document.createElement("table");
      for (const row of tags(xml, "row").slice(0, 400)) {
        const tr = table.insertRow();
        for (const c of tags(row, "c").slice(0, 60)) {
          const ref = c.getAttribute("r")?.match(/^[A-Z]+/)?.[0] || "";
          const index =
            [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
          if (index >= 60) break;
          while (tr.cells.length < index) tr.insertCell();
          const value = tags(c, "v")[0]?.textContent ?? c.textContent;
          tr.insertCell().textContent =
            c.getAttribute("t") === "s" ? shared[Number(value)] : value;
        }
      }
      holder.append(table);
    } else {
      for (const para of tags(xml, "p").slice(0, 5000)) {
        const p = document.createElement("p");
        p.textContent = tags(para, "t")
          .map((t) => t.textContent)
          .join("");
        holder.append(p);
      }
    }
  }
  return holder;
}
export async function readChatFiles(file: File) {
  if (file.size > 12 * 1024 * 1024) throw Error("导入文件过大");
  if (file.name.toLowerCase().endsWith(".zip")) {
    const docs = Object.values(
      extract(
        new Uint8Array(await file.arrayBuffer()),
        /(?:^|\/)chat_sessions\/[^/]+\.json$/,
      ),
    );
    if (!docs.length) throw Error("压缩包中没有 chat_sessions 数据");
    return docs.map((buf) => JSON.parse(strFromU8(buf)));
  }
  const data = JSON.parse(await file.text());
  return Array.isArray(data) ? data : [data];
}
