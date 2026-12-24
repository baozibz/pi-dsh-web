export const profiles = [
  { id: "standard", name: "标准模式" },
  { id: "chat", name: "对话模式" },
  { id: "minimal", name: "精简模式" },
  { id: "batch", name: "批量工具模式" },
  { id: "extensions", name: "扩展开发模式" },
] as const;
export type Profile = (typeof profiles)[number]["id"];
export function validProfile(value: unknown): value is Profile {
  return profiles.some((p) => p.id === value);
}
export const catalog = [
  {
    name: "代码审阅",
    type: "preset",
    content: "审阅当前变更，按影响程度报告可复现的问题、文件位置和验证步骤。",
  },
  {
    name: "测试设计",
    type: "skill",
    content:
      "结合当前工作区和需求，列出可观察的验收条件，覆盖边界、拒绝和重试路径。",
  },
  {
    name: "中文协作",
    type: "prompt",
    content: "使用简体中文回答。解释主要改动和实测结果，保留命令与 API 原名。",
  },
].map((item) => ({
  ...item,
  type: item.type as "skill" | "preset" | "prompt",
}));
