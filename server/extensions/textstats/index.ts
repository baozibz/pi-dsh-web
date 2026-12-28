import type { ExtensionContext } from "../../../shared/extensions.ts";

export default function activate(ctx: ExtensionContext) {
  const label = String(ctx.config.label).trim();
  if (!label || label.length > 40) throw Error("label 应为 1 至 40 个字符");
  const name = "pi__" + ctx.id + "__count";
  ctx.prompt(
    "For exact text statistics requested by the user, use " + name + ".",
  );
  ctx.command({
    name: "count",
    title: label,
    prompt: "请用 " + name + " 统计下面文本的字符数、汉字数和非空行数。\n",
  });
  ctx.tool(
    {
      name: "count",
      description:
        "Count Unicode code points, Han characters and nonempty lines in the supplied text.",
      parameters: {
        text: { type: "string", description: "Text to measure verbatim" },
      },
    },
    ({ text }) => {
      if (typeof text !== "string") throw Error("需要文本");
      return {
        label,
        characters: Array.from(
          ctx.config.includeSpaces ? text : text.replace(/\s/gu, ""),
        ).length,
        han: text.match(/\p{Script=Han}/gu)?.length ?? 0,
        lines: text.split(/\r\n?|\n/).filter((line) => line.trim()).length,
      };
    },
  );
}
