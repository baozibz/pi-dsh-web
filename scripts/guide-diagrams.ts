import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const ink = "#102d44",
  body = "#324f65",
  muted = "#536e80",
  line = "#cfdee6",
  white = "#fff";
const colors = {
  blue: ["#1559af", "#eef5ff", "#abc9ee"],
  teal: ["#006b61", "#e8f8f4", "#92d2c3"],
  gold: ["#925018", "#fff5e4", "#ecc895"],
  purple: ["#693eba", "#f5f1ff", "#cdbded"],
  red: ["#ac3944", "#fff1f1", "#efb8bc"],
  slate: [body, "#f3f7fa", line],
};
type Hue = keyof typeof colors;
export const size = { width: 1280, height: 880 };
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function text(
  x: number,
  y: number,
  value: string,
  font = 21,
  color = body,
  weight = 400,
  anchor: "start" | "middle" | "end" = "start",
  max = 0,
) {
  return (
    '<text x="' +
    x +
    '" y="' +
    y +
    '" fill="' +
    color +
    '" text-anchor="' +
    anchor +
    '" font-size="' +
    font +
    '" font-weight="' +
    weight +
    '"' +
    (max ? ' data-width="' + max + '"' : "") +
    ">" +
    escape(value) +
    "</text>"
  );
}
function center(
  x: number,
  y: number,
  value: string,
  font = 21,
  color = body,
  weight = 400,
  max = 0,
) {
  return text(x, y, value, font, color, weight, "middle", max);
}
function rect(
  x: number,
  y: number,
  w: number,
  h: number,
  fill = white,
  stroke = "none",
  r = 16,
) {
  return (
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    h +
    '" rx="' +
    r +
    '" fill="' +
    fill +
    '" stroke="' +
    stroke +
    '" stroke-width="1.6"/>'
  );
}
function path(d: string, color = line, dashed = false, attrs = "") {
  return (
    '<path d="' +
    d +
    '" fill="none" stroke="' +
    color +
    '" stroke-width="2.4" stroke-linejoin="round" ' +
    (dashed ? 'stroke-dasharray="7 6" ' : "") +
    attrs +
    "/>"
  );
}
function arrow(d: string, hue: Hue = "slate", both = false, dash = false) {
  const marker = "url(#arrow-" + hue + ")";
  return path(
    d,
    colors[hue][0],
    dash,
    'marker-end="' +
      marker +
      '"' +
      (both ? ' marker-start="' + marker + '"' : ""),
  );
}
function label(x: number, y: number, s: string, hue: Hue = "slate", max = 0) {
  return center(x, y, s, 18, colors[hue][0], 600, max);
}
function card(
  x: number,
  y: number,
  w: number,
  h: number,
  hue: Hue,
  title: string,
  ...rows: string[]
) {
  const [color, fill, stroke] = colors[hue];
  const nameY = y + h / 2 + 8 - (rows.length ? rows.length * 16 + 4 : 0);
  return (
    rect(x, y, w, h, fill, stroke) +
    center(x + w / 2, nameY, title, 24, color, 700, w - 22) +
    rows
      .map((s, i) =>
        center(x + w / 2, nameY + 37 + i * 31, s, 20, body, 400, w - 24),
      )
      .join("")
  );
}
function band(
  x: number,
  y: number,
  w: number,
  h: number,
  hue: Hue,
  heading: string,
  content: string,
) {
  const [color, fill] = colors[hue];
  return (
    rect(x, y, w, h, fill, "none", 12) +
    rect(x, y, 6, h, color, "none", 3) +
    text(x + 24, y + 33, heading, 21, color, 700, "start", w - 45) +
    text(x + 24, y + 65, content, 19, body, 400, "start", w - 45)
  );
}
function titleLine(x: number, y: number, tag: string, hue: Hue = "slate") {
  return text(x, y, tag, 20, colors[hue][0], 700);
}
const markers = Object.entries(colors)
  .map(
    ([id, [color]]) =>
      '<marker id="arrow-' +
      id +
      '" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0 L11 6 L0 12 Z" fill="' +
      color +
      '"/></marker>',
  )
  .join("");
function sheet(
  number: string,
  topic: string,
  title: string,
  desc: string,
  parts: string[],
  source: string,
) {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="880" viewBox="0 0 1280 880" role="img" aria-labelledby="title desc" xml:lang="zh-CN">',
    '<title id="title">' +
      escape(title) +
      '</title><desc id="desc">' +
      escape(desc) +
      "</desc>",
    "<defs>" + markers + "</defs>",
    '<g font-family="Segoe UI, Microsoft YaHei, PingFang SC, Noto Sans CJK SC, sans-serif">',
    rect(0, 0, 1280, 880, white, "none", 0),
    rect(44, 34, 56, 44, ink, "none", 11),
    center(72, 64, number, 22, white, 700),
    text(118, 67, title, 34, ink, 700, "start", 860),
    text(1234, 62, "Pi DSH Web    /    " + topic, 20, muted, 600, "end", 288),
    text(46, 115, desc, 22, body, 400, "start", 1184),
    path("M46 144H1234", line),
    ...parts,
    path("M46 806H1234", line),
    text(46, 850, source, 18, muted, 500, "start", 1020),
    text(1234, 850, number + "   /   06", 18, muted, 700, "end"),
    "</g></svg>",
    "",
  ].join("\n");
}

function overview() {
  return sheet(
    "01",
    "系统架构",
    "浏览器、执行后端和模型怎样协作？",
    "箭头表示请求或数据的方向。模型提出工具请求后，工作台根据会话权限决定能否执行。",
    [
      rect(455, 167, 382, 606, "#f7fafd", line, 20),
      center(646, 200, "Node.js  服务进程", 21, ink, 700),
      card(
        48,
        221,
        250,
        270,
        "blue",
        "浏览器",
        "app.ts · transport.ts",
        "会话与审批",
        "文件与任务面板",
        "终端与快捷指令",
      ),
      card(
        476,
        221,
        340,
        116,
        "blue",
        "HTTP 路由与事件",
        "main.ts · api/index.ts",
        "校验登录，分派操作",
      ),
      card(
        476,
        426,
        340,
        122,
        "teal",
        "Pi 或 OpenCode",
        "engine.ts · backends.ts",
        "拼装上下文，推进对话",
      ),
      card(
        476,
        634,
        340,
        116,
        "purple",
        "本轮工具表",
        "tools/index.ts · approvals.ts",
        "选择工具并检查审批",
      ),
      card(
        992,
        221,
        240,
        116,
        "slate",
        "SQLite",
        "store.ts",
        "会话、消息与配置",
      ),
      card(
        992,
        426,
        240,
        122,
        "teal",
        "模型端点",
        "Codex · Ollama",
        "或其他兼容服务",
      ),
      card(
        992,
        634,
        240,
        116,
        "purple",
        "执行位置",
        "文件与命令进程",
        "MCP 或 Worker",
      ),
      card(
        48,
        634,
        250,
        116,
        "gold",
        "交互终端",
        "process.ts",
        "PTY 进程与回显",
      ),
      arrow("M300 248H473", "blue"),
      label(386, 235, "POST /api/*", "blue", 156),
      arrow("M473 316H300", "blue", false, true),
      label(386, 302, "SSE 事件", "blue"),
      arrow("M646 340V423", "teal", true),
      text(662, 389, "请求与事件", 18, muted, 600),
      arrow("M646 551V631", "purple", true),
      text(662, 598, "调用与回执", 18, muted, 600),
      arrow("M819 279H989", "slate", true),
      label(904, 263, "读写记录"),
      arrow("M819 487H989", "teal", true),
      label(904, 468, "上下文与回复", "teal"),
      arrow("M819 691H989", "purple", true),
      label(904, 675, "工具执行", "purple"),
      arrow("M173 494V631", "gold", true),
      text(193, 557, "WebSocket", 19, colors.gold[0], 600),
      text(193, 584, "/terminal", 19, body),
      arrow("M819 447H960V320H989", "slate"),
      label(889, 398, "消息落库", "slate", 120),
    ],
    "web/app.ts     ·     server/api/index.ts     ·     server/engine.ts     ·     server/backends.ts     ·     server/store.ts",
  );
}

function sequence() {
  const lane = [144, 474, 806, 1136];
  const call = (
    left: number,
    right: number,
    y: number,
    msg: string,
    hue: Hue = "slate",
    back = false,
  ) => {
    const a = lane[left],
      b = lane[right],
      dir = Math.sign(b - a);
    return (
      arrow(
        "M" + (a + dir * 3) + " " + y + "H" + (b - dir * 4),
        hue,
        false,
        back,
      ) +
      center(
        (a + b) / 2,
        y - 11,
        msg,
        19,
        colors[hue][0],
        600,
        Math.abs(b - a) - 14,
      )
    );
  };
  return sheet(
    "02",
    "调用时序",
    "发送「Pi 统计」后，何时执行插件？",
    "从上往下读。以已启用的文本统计为例，只展示一次成功调用。虚线横箭头表示回传。",
    [
      ...lane.map(
        (x, i) =>
          rect(
            x - 106,
            170,
            212,
            54,
            [colors.blue, colors.teal, colors.slate, colors.purple][i][1],
          ) +
          center(
            x,
            205,
            ["浏览器", "Engine 与 Pi", "模型", "插件 Worker"][i],
            22,
            [colors.blue, colors.teal, colors.slate, colors.purple][i][0],
            700,
          ) +
          path("M" + x + " 224V705", line, true),
      ),
      call(0, 1, 267, "①  POST /api/prompt", "blue"),
      call(1, 0, 309, "accepted · 请求已受理", "slate", true),
      call(1, 2, 352, "②  发送历史和工具表", "teal"),
      call(2, 1, 396, "请求 pi__textstats__count", "teal", true),
      call(1, 0, 440, "③  approval 事件，刷新状态", "gold", true),
      call(0, 1, 484, "确认参数，POST /api/answer", "gold"),
      rect(855, 348, 337, 126, colors.red[1], colors.red[2], 12),
      text(874, 384, "拒绝、取消或已换版本", 20, colors.red[0], 700),
      text(874, 418, "结束这次工具请求。", 19, body),
      text(874, 448, "不会把参数送给新实例。", 19, body),
      call(1, 3, 528, "④  再次检查实例，发送参数和调用序号", "purple"),
      call(3, 1, 572, "返回 4 个字符、2 个汉字、1 个非空行", "purple", true),
      call(1, 2, 616, "⑤  把工具结果交给模型", "teal"),
      call(2, 1, 660, "生成回答", "teal", true),
      call(1, 0, 698, "⑥  SSE 增量与完整消息", "blue", true),
      band(
        46,
        715,
        1188,
        83,
        "blue",
        "如何判断执行成功？",
        "展开工具消息核对参数与结果。收到 accepted 只表示工作台接受了请求，最终状态还要查看会话记录。",
      ),
    ],
    "server/api/sessions.ts     ·     server/approvals.ts     ·     server/extensions.ts     ·     server/extension-worker.ts",
  );
}
function reload() {
  return sheet(
    "03",
    "插件生命周期",
    "更换插件代码，哪些会话会受到影响？",
    "沿上方三步准备候选版本，再从右向左看加载结果。旧实例在新实例就绪和配置保存后才退出。",
    [
      card(
        48,
        180,
        302,
        143,
        "blue",
        "1  扫描本地目录",
        "plugin.json 与入口文件",
        "读取内容，不执行代码",
      ),
      card(
        490,
        180,
        300,
        143,
        "gold",
        "2  用户确认加载",
        "检查版本、模式与配置",
        "启用或重载",
      ),
      card(
        930,
        180,
        302,
        143,
        "purple",
        "3  新建 Worker",
        "调用 activate(ctx)",
        "注册工具、指令与提示词",
      ),
      arrow("M353 251H487", "blue"),
      label(420, 235, "清单与摘要", "blue", 128),
      arrow("M793 251H927", "purple"),
      label(860, 235, "启动实例", "purple"),
      arrow("M1081 326V387", "purple"),
      card(
        930,
        390,
        302,
        146,
        "purple",
        "候选实例就绪？",
        "启动期限 7 秒",
        "检查注册和加载结果",
      ),
      arrow("M927 462H793", "teal"),
      label(860, 444, "就绪", "teal"),
      card(
        490,
        390,
        300,
        146,
        "teal",
        "保存并切换",
        "先写入 SQLite",
        "再替换内存中的实例",
      ),
      arrow("M487 462H353", "teal"),
      label(420, 444, "切换成功", "teal"),
      card(
        48,
        390,
        302,
        146,
        "teal",
        "新版本生效",
        "关闭旧实例，执行清理",
        "刷新网页与下一轮工具表",
      ),
      arrow("M1081 539V607", "red", false, true),
      text(1098, 581, "启动失败", 18, colors.red[0], 600),
      arrow("M640 539V571H989V607", "red", false, true),
      center(817, 560, "保存失败", 18, colors.red[0], 600),
      card(
        930,
        610,
        302,
        149,
        "red",
        "放弃候选实例",
        "保留已有实例和模式",
        "首次加载失败则没有工具",
      ),
      band(
        48,
        585,
        770,
        87,
        "gold",
        "服务重启",
        "只自动加载已启用且清单与入口摘要匹配的本地插件。依赖文件需另行审查。",
      ),
      band(
        48,
        688,
        770,
        87,
        "blue",
        "会话范围",
        "按模式和权限筛选。插件停用或换版后，尚未批准的旧工具请求无法继续。",
      ),
    ],
    "server/extension-catalog.ts     ·     server/extensions.ts     ·     server/extension-runtime.ts     ·     server/extension-worker.ts",
  );
}
function jobs() {
  return sheet(
    "04",
    "后台进程",
    "拿到 job_id 后，命令还在运行吗？",
    "从已获准执行的模型命令开始。沿分支看进程如何进入后台，再区分查看输出、消费输出与退出通知。",
    [
      card(
        48,
        186,
        282,
        139,
        "blue",
        "模型调用命令工具",
        "pwsh 或 bash",
        "Jobs.execute",
      ),
      card(
        492,
        186,
        296,
        139,
        "gold",
        "前台等待",
        "按 timeoutMs 等待退出",
        "精简模式禁止转后台",
      ),
      card(
        950,
        186,
        282,
        139,
        "slate",
        "前台返回",
        "退出码与本次输出",
        "不保留后台条目",
      ),
      arrow("M333 255H489"),
      label(411, 239, "默认前台"),
      arrow("M791 255H947"),
      label(869, 239, "已退出"),
      arrow("M189 328V444H489", "blue"),
      label(339, 425, "显式后台 · 立即返回 job_id", "blue", 272),
      arrow("M640 328V383", "gold"),
      text(655, 361, "超时且允许转后台", 18, colors.gold[0], 600),
      card(
        492,
        386,
        296,
        133,
        "teal",
        "后台记录",
        "job_id 关联原进程",
        "保留有限输出与读取位置",
      ),
      arrow("M791 451H947", "teal"),
      label(869, 433, "进程关闭", "teal"),
      card(
        950,
        386,
        282,
        133,
        "slate",
        "记录最终状态",
        "成功、失败或已终止",
        "保存退出码，唤醒等待方",
      ),
      arrow("M574 522V549H215V589", "blue"),
      arrow("M706 522V589", "purple"),
      arrow("M1091 522V589", "teal", false, true),
      card(
        48,
        592,
        334,
        120,
        "blue",
        "面板查看",
        "按各任务位置续读输出",
        "不移动模型的读取位置",
      ),
      card(
        473,
        592,
        334,
        120,
        "purple",
        "模型调用 job_output",
        "只推进本次返回的字符数",
        "more 为真时继续读取",
      ),
      card(
        898,
        592,
        334,
        120,
        "teal",
        "尝试通知所属会话",
        "模型任务正常或失败退出",
        "未被消费且会话条件允许",
      ),
      center(
        640,
        765,
        "等待 job_output 超时只会结束本次等待。要终止运行中的进程，需主动停止或调用 job_kill。",
        21,
        ink,
        600,
        1170,
      ),
    ],
    "server/jobs.ts     ·     web/jobs.ts     ·     server/engine.ts     ·     test/job-updates.test.ts",
  );
}

function delegation() {
  return sheet(
    "05",
    "调度与委派",
    "自动化、子会话和团队任务如何协作？",
    "左右是两条独立路径。自动化决定何时启动会话，子会话负责分工。两者都通过 Engine.run 执行。",
    [
      rect(48, 168, 566, 490, "#f6faff", colors.blue[2], 18),
      rect(666, 168, 566, 490, "#f3faf8", colors.teal[2], 18),
      center(331, 206, "自动化计划    /    tasks", 23, colors.blue[0], 700),
      center(949, 206, "异步委派    /    ChildAgents", 23, colors.teal[0], 700),
      card(
        73,
        231,
        516,
        101,
        "blue",
        "每 2 秒检查到期计划",
        "目标会话忙时暂缓，保留原到期时间",
      ),
      card(
        691,
        231,
        516,
        101,
        "teal",
        "主会话调用 subagent 或 subagent_fork",
        "最多同时运行 6 个直属子会话",
      ),
      arrow("M331 335V382", "blue"),
      arrow("M949 335V382", "teal"),
      card(
        73,
        385,
        516,
        101,
        "blue",
        "更新计划并标记运行中",
        "投递到已有会话、首次创建后复用或每次新建",
      ),
      card(
        691,
        385,
        516,
        101,
        "teal",
        "创建计划模式的子会话",
        "异步开始执行，主会话先拿到成员名和会话 ID",
      ),
      arrow("M331 489V536", "blue"),
      arrow("M949 489V536", "teal"),
      card(
        73,
        539,
        516,
        101,
        "blue",
        "会话返回后写入回执",
        "记录会话、状态与错误，最多保留最近 50 条",
      ),
      card(
        691,
        539,
        516,
        101,
        "teal",
        "报告进入主会话的消息队列",
        "wait_agent 取回，或在条件满足时唤醒主会话",
      ),
      band(
        48,
        690,
        1184,
        92,
        "gold",
        "共享任务板只记录协作状态",
        "前置任务、负责人和版本写在根会话中。仅分配卡片不会启动子会话，需要另行委派或发消息。",
      ),
    ],
    "server/automation.ts     ·     server/engine.ts     ·     server/schedule.ts     ·     server/agents.ts     ·     server/team.ts",
  );
}
function storage() {
  return sheet(
    "06",
    "部署与存储",
    "刷新页面和重启服务会丢失什么？",
    "以仓库的 Compose 模板为例。蓝色表示入口，虚线框中的运行状态随进程退出而消失，底部两卷分别保存历史与文件。",
    [
      card(
        48,
        184,
        290,
        126,
        "blue",
        "本机浏览器",
        "127.0.0.1 · 默认 8787",
        "保留主题和侧栏偏好",
      ),
      arrow("M341 247H487", "blue", true),
      label(414, 229, "端口映射", "blue"),
      card(
        490,
        184,
        300,
        126,
        "blue",
        "pi-web 容器",
        "Node.js · 8787",
        "Web、API 与 Pi 引擎",
      ),
      arrow("M793 247H939", "teal", true),
      label(866, 229, "模型请求", "teal"),
      card(
        942,
        184,
        290,
        126,
        "teal",
        "容器外的模型",
        "兼容端点或宿主机服务",
        "按部署配置访问",
      ),
      arrow("M640 313V377", "slate"),
      path(
        "M65 380H1215Q1232 380 1232 397V516Q1232 533 1215 533H65Q48 533 48 516V397Q48 380 65 380Z",
        colors.gold[0],
        true,
      ),
      titleLine(74, 416, "Node 进程内存", "gold"),
      text(
        1204,
        416,
        "刷新可重新连接    /    服务重启后重建",
        19,
        colors.gold[0],
        600,
        "end",
      ),
      card(74, 437, 326, 72, "gold", "登录设备与待审批请求"),
      card(477, 437, 326, 72, "gold", "运行中的会话与终端"),
      card(880, 437, 326, 72, "gold", "后台进程记录与插件实例"),
      arrow("M331 537V602", "blue", true),
      text(350, 577, "读取配置，写入历史", 18, colors.blue[0], 600),
      arrow("M949 537V602", "teal", true),
      text(968, 577, "读写项目文件", 18, colors.teal[0], 600),
      card(
        48,
        605,
        566,
        132,
        "blue",
        "pi-data  →  /data",
        "pi.sqlite 存放会话、消息、计划和插件配置",
        "extensions/ 存放本地插件文件",
      ),
      card(
        666,
        605,
        566,
        132,
        "teal",
        "pi-workspace  →  /workspace",
        "项目源码、工作文件、工作区技能",
        "共享同一工作区的会话能读到相同文件",
      ),
      center(
        640,
        776,
        "备份时同时保留两个卷。恢复历史无法自动恢复后台进程，恢复项目文件也不会重建会话记录。",
        20,
        ink,
        600,
        1172,
      ),
    ],
    "compose.yaml     ·     Dockerfile     ·     server/store.ts     ·     server/devices.ts     ·     server/engine.ts",
  );
}

export const diagrams = {
  overview: overview(),
  sequence: sequence(),
  reload: reload(),
  jobs: jobs(),
  delegation: delegation(),
  storage: storage(),
};
export type DiagramName = keyof typeof diagrams;
export function writeDiagrams(check: boolean) {
  if (!check) mkdirSync("assets/architecture", { recursive: true });
  for (const [name, svg] of Object.entries(diagrams)) {
    const file = "assets/architecture/" + name + ".svg";
    if (check)
      assert.equal(
        readFileSync(file, "utf8").replaceAll("\r\n", "\n") === svg,
        true,
        file + " 需要运行 npm run docs:build 更新",
      );
    else writeFileSync(file, svg);
  }
}
