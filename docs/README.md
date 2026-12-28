# Pi DSH Web 图解手册

在文件里写一个只有你知道的编号，让 Pi 读出来。接着批准一次修改、撤销它，再让后台命令核对结果。沿途可以看到每一步传了什么、写在哪里，以及出错后该查哪条记录。

[架构图解](../ARCHITECTURE.md) · [六页图册 PDF](architecture.pdf) · [项目首页](../README.md) · [核心差异](../CORE-AUDIT.md) · [功能对照](../FEATURES.md) · [下载 ZIP 原文件](https://raw.githubusercontent.com/baozibz/pi-dsh-web/main/docs/guide.zip) · [导读源文件](../guide.json)

## 从这里开始

本页包含全部章节，直接向下阅读即可。想放大截图、搜索或操作示例，请在工作台点「更多 → 使用文档」。首页的「保存单页」会下载可独立打开的 HTML。

遇到「未知文件格式（guide.zip）」时，可直接读本页，也可以按[离线阅读与下载排查](#docs)保存文件。ZIP 需要先解压，再用浏览器打开其中的 index.html。

0.1.0 · 8879f54　第一次使用工作台，先跟着「读出第一个编号」做一遍。想排查故障，按屏幕上的症状查表。准备改代码，从组件图进入感兴趣的模块。

本书对应 Pi DSH Web 的 8879f54，功能对照采用 DeepSeek Harness 的 e018ed8。截图来自 Windows 上的临时工作区。图中的 demo 是本机测试服务，用预设回复驱动 Pi，实际调用文件工具和系统进程。第 7 章的 OpenCode 截图来自实际 Codex 请求。Docker、外部搜索服务和第三方扩展需要各自验证。六张架构图依据代码和部署模板绘制，图上的箭头表示控制或数据流向。

| 章节 | 主题 | 页面 |
| --- | --- | --- |
| 1 | 快速上手 | [第一次使用，怎样确认模型真的读到了文件？](#start) |
| 2 | 快速上手 | [怎样启动工作台，浏览器背后有哪些组件？](#map) |
| 3 | 快速上手 | [谁能进入工作区，如何撤销访问？](#access) |
| 4 | 快速上手 | [怎样使用本机已登录的 Codex？](#codex) |
| 5 | 执行机制 | [发送之后，浏览器为什么还要订阅事件？](#browser) |
| 6 | 执行机制 | [如何用接口复现一次会话？](#http) |
| 7 | 执行机制 | [Pi 怎样把模型的 read 请求变成文本？](#engine) |
| 8 | 执行机制 | [切换模式究竟改变了什么？](#profiles) |
| 9 | 执行机制 | [文件何时真正被改动？](#files) |
| 10 | 执行机制 | [搜索、回退和压缩分别保留了什么？](#history) |
| 11 | 执行机制 | [如何委派子会话，让多个成员共用一张任务板？](#team) |
| 12 | 执行机制 | [终端、后台任务和会话有什么关系？](#terminal) |
| 13 | 执行机制 | [自动化任务怎样避免重复启动？](#automation) |
| 14 | 执行机制 | [怎样给 Pi 装一个可插拔的工具？](#extensions) |
| 15 | 失败与验证 | [怎样区分模型、工具和界面故障？](#checks) |
| 16 | 失败与验证 | [Docker 模板会保存哪些数据？](#deploy) |
| 17 | 失败与验证 | [文档显示空白或「未知文件格式」怎么办？](#docs) |
| 18 | 复刻与扩展 | [如何独立实现并验收同类工作台？](#replica) |

<a id="start"></a>

## 1. 第一次使用，怎样确认模型真的读到了文件？

在工作区保存一行文字，提问时只告诉模型文件名。等它回答后，分别核对工具返回值和最终回答。即使你关掉页面再回来，也能在会话里查到这次读取。

### 已有工作台可以直接开始

本机服务启动后，打开终端打印的完整地址。默认端口是 8787。手动打开首页遇到登录框时，填写服务当前使用的 PI_TOKEN。没配置固定令牌时，请回到启动终端打开带 #token= 的完整链接。不要把这个链接转发给别人。下面使用默认工作区和练习数据。

[启动令牌与设备](#access) · [选择 Codex](#codex) · [第一次安装](#map)

### 先把编号留在文件里

![右侧编辑 note.txt，左侧选择会话，底部设置修改前询问和模型](../assets/guide/workspace.png)

**图 1**　① 保存文件。② 选择「修改前询问」。③ 选可用模型。④ 发出问题。图中的 demo 仅用于生成示例。

点左上角「新会话」。打开右上角「工作区面板」，在「文件」里点新建文件图标，输入 `note.txt`。如果文件已经存在，换个文件名，并同步修改下文的提问。

在编辑器里输入 `PI-7284`，按一次回车，然后点「保存」。你也可以自己选一个编号。关掉文件面板，再打开一次，确认这行文字已经保存。

回到输入框，选「标准模式」和「修改前询问」，选好模型。不要把编号粘到问题里，也不要用 @ 引用文件。这样就能判断模型是否走了读取工具。

**发送给模型**

```text
请用 read 读取 note.txt，告诉我文件里的编号。
```

### 按顺序展开两条记录

![模型发出路径为 note.txt 的 read 调用，工具返回 PI-7284，随后助手回答相同编号](../assets/guide/read.png)

**图 2**　上半段是请求参数。中间的「read · 已执行」显示工具取到的内容。最下面是模型据此生成的回答。

| 看哪里 | 本例会看到什么 | 不符合时检查什么 |
| --- | --- | --- |
| 调用 read | path 是 note.txt | 工作区是否选对，文件是否在子目录 |
| read · 已执行 | PI-7284 | 文件是否保存，工具是否提示路径或大小错误 |
| 助手的回答 | 包含同一个编号 | 检查工具返回后下一次模型请求是否失败 |

刷新浏览器并重新打开该会话。点开旧的工具结果仍会看到当时读到的编号。现在若手动改掉文件，历史里的值也不会跟着变。要读新值，需要再调用一次工具。

> **提示**　想继续动手，可以直接跳到「文件写入」。想知道页面为什么会先显示调用、再显示回答，按下图阅读。

1. [发出问题](#browser)　浏览器和服务如何通信
2. [模型调用](#engine)　两次推理之间发生什么
3. [文件写入](#files)　批准一次，再撤销
4. [后台核对](#terminal)　命令如何独立运行

### 如何做更严格的核验

配图固定使用同一个编号，方便逐行对照。验证真实模型时，`test/harness.ts` 每次写入一个新编号。`test/real.ts` 从磁盘取出预期值，分别核对工具消息、最后的回答和用量。

源码见 [`test/harness.ts#L22–25`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/harness.ts#L22-L25) · `PI-" + randomUUID`

源码见 [`test/real.ts#L36–48`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/real.ts#L36-L48) · `assert.equal(h.session.status`

[真实模型的验证方法](#checks)

[回到目录](#从这里开始)

<a id="map"></a>

## 2. 怎样启动工作台，浏览器背后有哪些组件？

这个仓库可以在没有 DSH 安装目录的机器上独立启动。上游克隆目录用来对照行为。npm 只安装本项目声明的依赖，前端由 esbuild 打包，服务端直接执行可擦除类型的 TypeScript。

### 从仓库启动

准备 Git、Node.js 24.9 或更高的兼容版本和 npm。本仓库已公开，可直接克隆。已有本地仓库时，跳过前两条命令，在项目根目录检查 Node 版本并安装依赖。

**PowerShell · 获取依赖**

```powershell
git clone https://github.com/baozibz/pi-dsh-web.git
Set-Location pi-dsh-web
node --version
npm ci
```

| 你准备用什么模型 | 首次启动前 | 启动后 |
| --- | --- | --- |
| 本机已登录的 Codex | 在 .env 设置 PI_CODEX_MODEL | 在新会话选择相同的模型 ID |
| 本机 Ollama | 用 ollama list 找到已安装的可用模型名，填入 PI_MODELS | 模型服务应在 PI_BASE_URL 指定的地址接受请求 |

[Codex 接入与验证](#codex) · [兼容端点和模型目录](#engine)

如果只想读文档，可以直接打开 docs/index.html。试用模型还需要一个可用的模型服务。默认兼容地址是本机 Ollama 的 http://127.0.0.1:11434/v1，默认模型为 qwen2.5:7b。用 ollama list 检查，缺少该模型时可执行 ollama pull qwen2.5:7b。选择 Codex 时可跳过 Ollama，按第 4 章准备 .env。

**PowerShell · 启动与健康检查**

```powershell
npm start
# 保留上面的进程，在另一个终端检查
Invoke-RestMethod http://127.0.0.1:8787/healthz
```

默认情况下，浏览器、接口和文档使用同一个端口。看到 `ok` 为真，说明 Node 进程能够答复请求。下一步仍需验证模型。如果提示端口被占用，先检查原有工作台是否还在运行，避免两个服务同时调度同一数据目录。

### 一次启动分别做了什么

`npm start` 先运行 `prestart`。TypeScript 编译器先检查类型，esbuild 再从 `web/app.ts` 打包出浏览器能执行的 `web/app.js`。Node 直接运行 `server/main.ts`。改过前端源码时记得重新构建，改过服务端代码或环境变量时需要重启服务。

源码见 [`package.json#L14–22`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/package.json#L14-L22) · `"build":`

源码见 [`tsconfig.json#L14–19`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/tsconfig.json#L14-L19) · `erasableSyntaxOnly`

服务先确定工作区根目录和数据目录，建立 SQLite 表，再加载模型并创建 Engine。Engine 持有运行中的会话和审批请求。页面刷新只会重新连接这个进程。重启进程会重建这些内存对象。

源码见 [`server/main.ts#L19–29`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/main.ts#L19-L29) · `const db = new Store`

### 同一个网页里的三条通信路径

箭头表示页面向服务发起的操作。HTTP 请求提交指令。SSE 是服务端发送事件的长连接，它持续把文字和状态送回页面。终端则用 WebSocket 双向传递按键和回显。点图中的节点可以跳到对应章节。

```mermaid
flowchart LR
  N0["浏览器"]
  N1["HTTP 请求"]
  N2["订阅事件"]
  N3["终端按键"]
  N4["会话与工具"]
  N5["SSE 连接"]
  N6["终端进程"]
  N0 --> N1
  N0 --> N2
  N0 --> N3
  N1 --> N4
  N2 --> N5
  N3 --> N6
```

[浏览器](#browser) · [HTTP 请求](#http) · [订阅事件](#browser) · [终端按键](#terminal) · [会话与工具](#engine) · [SSE 连接](#browser) · [终端进程](#terminal)

源码见 [`server/main.ts#L76–87`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/main.ts#L76-L87) · `const server = createServer`

| 组成 | 入口 | 责任 |
| --- | --- | --- |
| 浏览器 | web/index.html 与 web/app.ts | 渲染、输入、审批、事件订阅和文件面板 |
| 服务 | server/main.ts | 登录、路由、状态快照、事件扇出和计时器 |
| 智能体 | server/engine.ts 与 models.ts | 工具权限、模型调用、子会话和任务调度 |
| 持久层 | server/store.ts | SQLite 对象、消息序列、文件路径和差异 |
| 系统进程 | server/process.ts、server/jobs.ts | 交互终端、Git、MCP 子进程和可追踪的命令 |
| 共享定义 | shared/types.ts 与 catalog.ts | 消息周边数据、预设和内置插件目录 |
| 协作和调度 | server/agents.ts、team.ts、schedule.ts | 子会话投递、任务依赖和下一次执行时间 |

### 同一份数据到底放在哪儿

| 位置 | 例子 | 刷新或重启后 |
| --- | --- | --- |
| 浏览器 | 主题、上次选择的模型、侧栏尺寸 | 同一浏览器通常保留。另一台设备有自己的设置 |
| Node 内存 | 待批准请求、流式片段、后台命令、终端和设备登录 | 刷新后可重连。服务重启会丢失这些运行状态 |
| 默认目录 .data | pi.sqlite 中的会话、消息、任务配置和变更 | 重启后仍在。换数据目录会看到另一套记录 |
| 默认目录 .workspace | note.txt 和实际工作文件 | 换会话仍可访问同一工作区的文件 |

把 `.data` 放在工作区外。服务会检查两个目录的关系，避免在工作区内直接浏览会话数据库。

源码见 [`server/store.ts#L56–61`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/store.ts#L56-L61) · `check(!inside(this.root, this.data)`

> **注意**　tsconfig 开启 strict 和 noImplicitAny，单独关闭了 strictNullChecks 与 useUnknownInCatchVariables。对象在 API 边界仍需要运行时校验。

### 从哪张图开始追一次请求？

![浏览器、Node 服务、Pi 和 OpenCode 执行后端、模型、SQLite、工具执行位置和终端之间的数据通路](../assets/architecture/overview.svg)

**架构图 01**　沿左侧蓝色箭头看网页请求与事件。沿中间绿色箭头找引擎和模型。左下的终端有独立连接，命令回显不会自动变成模型的工具结果。

以默认的 Pi 后端和标准模式为例，浏览器用 HTTP 提交问题。服务端依据会话组装历史、模型和工具，Pi 负责把工具请求交给执行器，再把结果交回模型。消息结束后 Engine 写入 SQLite，并把完成的消息推给页面。交互终端的按键走单独的 WebSocket 连接。

源码见 [`server/engine.ts#L373–388`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L373-L388) · `const adapter = resolveBackend`

源码见 [`server/process.ts#L138–151`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/process.ts#L138-L151) · `url.pathname === "/terminal"`

| 如果你在查 | 沿图追到哪里 | 下一步证据 |
| --- | --- | --- |
| 页面已打开，消息没有回复 | 网页到服务，再到模型 | 检查登录状态和模型配置。重连后先读会话历史，避免重复发送。 |
| 点了允许，插件还没返回 | 模型到本轮工具表，再到 Worker | 核对批准的是哪条请求，期间是否重载。第 7 章展示完整时序。 |
| 任务已经结束，模型还没取到输出 | 执行位置和所属会话 | 查任务归属、退出码和已读位置。第 12 章展示三条结果路径。 |
| 重启后文件还在，历史却没有了 | SQLite 和工作区文件 | 确认连接了正确的数据目录。第 16 章对照两个卷。 |

### 加一个后端或工具，哪些地方需要改？

以读取 note.txt 为例。输入框只负责提交问题，服务端决定本次允许调用哪些工具。Pi 和 OpenCode 把模型给出的 read 请求交给同一组工作区工具。这样新增一个文件工具时，只需维护一处路径、权限和执行逻辑。

| 要改的行为 | 从哪个模块开始 | 需要验证什么 |
| --- | --- | --- |
| 新增后端 | server/agent.ts 定义适配器，server/backends.ts 注册工厂，shared/types.ts 列出后端标识 | 输入框和任务表单都使用状态快照的 backends。先验证未配置时的提示，再验证停止、排队和历史。 |
| 新增文件工具 | server/tools/workspace.ts 定义能力，server/tools/index.ts 组合本轮工具 | 只读和计划模式不能出现修改工具。批准后重新检查实际文件内容。 |
| 新增网页接口 | server/api 下的 sessions、workspace 或 settings | 重名命令在启动时拒绝。直接调用命令组的测试不包含 HTTP 登录。 |
| 修改自动化投递 | server/automation.ts 管理目标、忙时等待和回执，server/schedule.ts 计算时间 | 新会话使用任务配置，已有会话沿用自身后端。 |

源码见 [`server/api/index.ts#L8–29`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/index.ts#L8-L29) · `export function createApi`

源码见 [`server/agent.ts#L5–28`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/agent.ts#L5-L28) · `export interface SessionAgent`

源码见 [`server/backends.ts#L7–29`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/backends.ts#L7-L29) · `const adapters:`

工具工厂按职责引用有限的接口。比如任务板需要读取成员和更新会话，审批服务只对页面提供请求摘要和回答入口。共享类型可以被前后端共同引用，禁止反向依赖。这个约束由测试检查，不提供运行时沙箱。

源码见 [`server/ports.ts#L36–59`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/ports.ts#L36-L59) · `export interface BoardHost`

源码见 [`test/boundaries.test.ts#L37–63`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/boundaries.test.ts#L37-L63) · `production modules keep`

[对照模块图和改动清单](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/ARCHITECTURE.md#modules)

[02 调用时序](#engine) · [03 插件生命周期](#extensions) · [04 后台进程](#terminal) · [05 调度与委派](#automation) · [06 部署与存储](#deploy)

[完整架构图解](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/ARCHITECTURE.md) · [六页 PDF 图册](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/docs/architecture.pdf)

[回到目录](#从这里开始)

<a id="access"></a>

## 3. 谁能进入工作区，如何撤销访问？

### 看到登录框，该填哪一个值？

启动令牌 `PI_TOKEN` 是这台工作台的访问凭据。它与模型 API 密钥、Codex 账号登录相互独立。打开 `.env` 查看时只取等号右边的值，不要把整行、文件或登录链接发到聊天里。

| 启动方式 | 怎样登录 | 服务重启后 |
| --- | --- | --- |
| 已在 .env 配置 PI_TOKEN | 打开工作台首页，输入已保存的值 | 再次用同一个令牌登录，除非配置已变 |
| 未配置令牌且仅监听本机 | 打开当前进程在终端输出的完整链接 | 旧链接失效，使用新进程输出的链接 |
| 本地脚本 | 在 Authorization 头中使用 Bearer 和同一令牌 | 更新运行脚本的环境变量 |

启动脚本读取本项目的 `.env`。已经在进程环境设置的同名变量优先。Node 读取 `.env` 不会替另一个 PowerShell 窗口设置变量。

源码见 [`server/main.ts#L32–38`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/main.ts#L32-L38) · `const token = process.env.PI_TOKEN`

源码见 [`server/main.ts#L171–173`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/main.ts#L171-L173) · `process.env.PI_TOKEN ? ""`

### 登录之后，浏览器保存了什么？

客户端读入 URL 片段中的令牌并提交登录。服务返回 HttpOnly、SameSite=Strict 的随机 Cookie。API 也接受使用启动令牌的 Bearer 请求，便于本机脚本测试。

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 地址栏 | 登录请求 | 页面提取链接片段，清理地址栏。手工提交表单也会进入 boot。 | [`web/app.ts#L3584–3589`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L3584-L3589) · `const launchToken =` |
| 登录接口 | 设备表 | 服务校验启动令牌，成功后返回该设备独立的 Cookie。 | [`server/main.ts#L121–125`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/main.ts#L121-L125) · `if (path === "/api/login")` |
| 后续请求 | 认证检查 | 有 Origin 时先比对主机与端口，再检查 Bearer 或设备 Cookie。 | [`server/main.ts#L45–51`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/main.ts#L45-L51) · `function verify(` |

源码见 [`server/devices.ts#L27–38`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/devices.ts#L27-L38) · `login(req:`

### 只让一台设备退出，还是让旧令牌失效？

在左下角的更多菜单打开已连接设备。撤销某条记录会使它的 Cookie 失效，并通知已登记的连接释放资源。服务重启会清空内存中的设备表。只要某人仍持有有效的启动令牌，仍然可以重新登录。

如果担心启动令牌本身已泄露，先等待任务结束，再替换 `.env` 里的值并重启。已有设备需要重新登录。不要在运行中的命令还需要输出时强制重启。

源码见 [`server/devices.ts#L55–61`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/devices.ts#L55-L61) · `revoke(id: string)`

| 场景 | 预期结果 |
| --- | --- |
| 未登录访问 /healthz | 得到进程健康响应 |
| 未登录访问 /api/state | HTTP 401 |
| 携带合法 Cookie 跨来源请求 | 来源主机与服务主机不一致时拒绝 |
| 非本机监听 | 需要显式 PI_TOKEN，至少 16 个字符 |

> **注意**　这是单用户工作台。设备共享一个用户的数据。不要把设备管理当作多租户隔离。服务应只在可信的网络边界内运行。

[回到目录](#从这里开始)

<a id="codex"></a>

## 4. 怎样使用本机已登录的 Codex？

已经在本机登录 Codex 时，可用 Pi 的原生 Codex Responses 接口。浏览器显示的是模型 ID。首次切换建议使用新会话，避免把旧模型的历史一并交给新模型。

### 启用并验证

本机运行 Node 服务的用户需要能读取自己的 Codex 登录状态。将下方配置加入项目的 .env，然后重新启动。模型 ID 需要同时在本机账号可用列表和当前 Pi 版本中出现。示例 ID 来自项目已有的 Codex 联调记录。

**.env 示例**

```text
PI_CODEX_MODEL=gpt-6.3-astra
```

**PowerShell · 启动和独立验证**

```powershell
npm start
# 在另一个终端执行
npm run verify-codex
```

登录工作台后，确认输入区右下角显示选定模型。浏览器记忆的上次选择和已有会话的模型会保留。需要时点击模型名称重新选择。设置中的「测试连接」只验证单次响应，verify-codex 会在独立临时工作区检查真实工具结果和最终答案。

源码见 [`test/real.ts#L7–20`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/real.ts#L7-L20) · `const useCodex`

### 为什么列表里还有别的模型？

工作台先读取数据库里的模型目录，再单独登记已启用的 Codex 模型。页面把当前配置的 Codex 排到前面，但已打开的会话有自己的 `model`。换了 `.env` 后，先在新会话验证，再决定要不要切换旧对话。

源码见 [`server/api/sessions.ts#L63–70`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L63-L70) · `Number(b.id === process.env.PI_CODEX_MODEL)`

源码见 [`web/app.ts#L2847–2852`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L2847-L2852) · `if (act === "setModel")`

### 从模型配置到调用

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 启动配置 | 本地目录 | 启用时使用 Pi 的模型描述创建数据库记录。只写入元数据。 | [`server/codex.ts#L21–40`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/codex.ts#L21-L40) · `export function configureCodex` |
| Agent | 固定提供方 | 按来源分支，使用 Pi 的 Codex 流式协议和顺序工具执行。 | [`server/models.ts#L87–104`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/models.ts#L87-L104) · `config.source === "codex"` |
| 提供方 | 本地登录 | 每次请求需要凭据时读取本机登录，不在浏览器储存副本。 | [`server/codex.ts#L48–63`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/codex.ts#L48-L63) · `function codexLogin` |

服务读取 CODEX_HOME 下的 auth.json，未指定时使用当前用户主目录的 .codex。登录与续期由 Codex 自身处理。禁止在模型页面修改受管模型的地址，也不需要把登录文件粘贴到页面或复制进项目。

> **注意**　模型切换会改变数据接收方。选择远程模型后，当前对话、选中的附件和工具结果会提交给相应服务。工作台凭据持有人可使用此集成。不要将登录文件、.env 或数据卷加入 Git。

### 连接超时或没有回复

| 现象 | 如何处理 |
| --- | --- |
| 找不到有效登录 | 在运行工作台的同一用户下重新登录 Codex，再点测试连接。 |
| Pi 不支持该 ID | 在本机 Codex 可用模型和项目锁定的 Pi 目录中选择共同支持的 ID。 |
| 网络直连超时 | 如系统已配置信任的代理，将 HTTPS_PROXY 设为实际地址，NO_PROXY 包含 localhost、127.0.0.1 和 ::1。用 npm start 启动。 |
| 刷新后仍是旧模型 | 新建会话，在输入区切换模型。已保存的历史会话继续沿用各自模型。 |
| 容器中没有 Codex 登录 | 本机登录不会自动挂入容器。当前 Compose 模板配置的是兼容 API 地址与密钥。 |

> **提示**　验证时对照最后一条助手消息中的模型 ID。`verify-codex` 还会校验 read 的返回值。验证命令会发起真实模型请求并产生用量。

### 沿着报错找负责的组件

| 屏幕或日志 | 发生的阶段 | 下一步 |
| --- | --- | --- |
| 当前 Pi 版本不支持这个 Codex 模型 | 启动时查 Pi 模型目录及协议 | 核对模型 ID 和锁定的 Pi 版本 |
| 已有同名模型 | 配置写入模型目录 | 检查同名自定义端点，先保存其配置再处理冲突 |
| 未找到有效的本机 Codex 登录 | 调用提供方前获取凭据 | 检查启动服务的用户和 CODEX_HOME，在 Codex 中完成登录 |
| 连接探测成功，读取测试失败 | 普通文本请求之后的工具调用 | 检查预设、工具结果与最后一条模型消息 |

[回到目录](#从这里开始)

<a id="browser"></a>

## 5. 发送之后，浏览器为什么还要订阅事件？

点击发送时，浏览器把普通文本和引用内容按顺序拼接。图片单独放入 images。初次发送会先创建会话，随后附带会话 ID 和 requestId 提交提示。空白消息在运行期间用于停止。

源码见 [`web/app.ts#L2133–2152`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L2133-L2152) · `async function send(`

### 切换工作区时，没发出去的内容在哪里？

在工作区 A 的「新会话」写一句话并附上文件，切到工作区 B，输入框和附件栏应为空。再回 A，文字和文件还在。刷新标签页后，文字通常可以恢复，文件需要重新添加。

| 内容 | 存放位置 | 保留边界 |
| --- | --- | --- |
| 普通文字 | 以工作区 ID 和会话 ID 组成键，写入当前标签页的 sessionStorage | 最多 16 份，每份最多 65,536 个 UTF-16 代码单元。若浏览器拒绝存储，只能在当前页面保留。 |
| 附件和超长文字 | 页面内存 | 换会话可以找回，刷新或关闭页面后丢失。 |
| 当前选中的会话 | 优先读取标签页的选择 | 在另一个标签页打开 B，刷新本页仍回到 A。退出登录会清理当前标签页草稿。 |

源码见 [`web/drafts.ts#L25–55`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/drafts.ts#L25-L55) · `restore(state:`

源码见 [`web/drafts.ts#L151–165`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/drafts.ts#L151-L165) · `private save(`

发送时先记下这份草稿、文本版本和本次附件。等响应返回，只有文本版本相同才清空文字，附件也只移除已经发送的那些。即使在等待期间切换到 B，或者在 A 输入下一句话，回执也不会抹掉新内容。旧版没有会话 ID 的草稿，只在工作区唯一时自动迁移。

源码见 [`web/drafts.ts#L107–126`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/drafts.ts#L107-L126) · `submitted(entry:`

源码见 [`web/app.ts#L2173–2206`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L2173-L2206) · `drafts.submitted(owner`

源码见 [`test/drafts-browser.ts#L111–135`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/drafts-browser.ts#L111-L135) · `A submitted`

### 收到 accepted 后，还要等什么？

假设当前会话叫「核对文件编号」。点发送后，输入框清空，模型可能还在排队。浏览器把你的请求交给 `POST /api/prompt`。服务先登记这次运行，再通过之前打开的 `GET /api/events` 连接陆续发回进度。这个由服务器持续向页面送消息的机制叫 SSE。

图中上路是提交，下路是接收。两条路径按会话 ID 汇合。对话里的 `sid` 和提示请求体的 `id` 表示同一个会话。`requestId` 只标识这次提交。

```mermaid
flowchart LR
  N0["浏览器"]
  N1["提交问题"]
  N2["订阅事件"]
  N3["收到受理回执"]
  N4["接收片段与消息"]
  N0 --> N1
  N0 --> N2
  N1 --> N3
  N2 --> N4
```

[浏览器](#browser) · [提交问题](#http) · [订阅事件](#browser) · [收到受理回执](#http) · [接收片段与消息](#engine)

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 输入框 | 会话接口 | 首条消息发出前取得新的会话 ID。 | [`web/app.ts#L2179–2192`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L2179-L2192) · `const session = await api("new"` |
| 提示接口 | Engine.run | 空闲会话异步启动。接口返回 accepted，后续状态通过事件发送。 | [`server/api/sessions.ts#L287–291`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L287-L291) · `if (engine.isRunning(id))` |
| Pi 回调 | 事件流 | 把思考和正文增量区分为两个键。 | [`server/pi.ts#L36–44`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/pi.ts#L36-L44) · `e.type === "message_update"` |
| 事件流 | 消息列表 | 只处理当前会话的消息，结束后重新请求历史。 | [`web/app.ts#L1079–1093`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L1079-L1093) · `message(data) {` |

| 页面上的现象 | 收到的事件 | 前端如何处理 |
| --- | --- | --- |
| 助手的正文逐字出现 | delta | 按 text 或 thinking 累加，合并到下一帧绘制 |
| 出现「执行 read」 | tool | 更新当前工具名，等待结果 |
| 输入框上方出现「优先插话」或「已排队」 | queued | 直接采用服务端的等待顺序。消息进入历史时，message 事件会带回剩余队列。 |
| 出现可以展开的返回值 | message | 把完整消息放进列表，重新绘制对话 |
| 出现「允许一次」 | approval | 重新请求全局状态，从待确认项里选出当前会话的请求 |
| 本轮停止转动 | finished | 清空等待列表，重新取历史及当前变更面板 |

假如你在读取过程中切到会话 B，A 的模型仍继续运行。页面根据 `sid` 过滤对话增量。任务数和审批提示有自己的更新路径，所以你还可以在侧栏看到别的会话正在等你处理。

源码见 [`web/transport.ts#L80–88`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/transport.ts#L80-L88) · `if (data.sid !== view.session())`

### 中途插入和追加消息

在模型运行期间按 Enter，追加消息会交给 followUp。按 Ctrl + Enter，插话会交给 steer，在后端下一次允许引导时处理。两类消息分别保持提交顺序。正在启动、运行工作流或追加图片时，服务会拒绝不兼容的请求，输入框保留内容。

源码见 [`server/engine.ts#L324–347`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L324-L347) · `const running = this.active.get(id)`

例如，先让 Pi 检查整个项目，随后补一句「先看 note.txt」。希望下一步就考虑这句话，用 Ctrl + Enter。希望上一件事结束后再开始下一项检查，按 Enter。两者都不会自动撤销已经执行的命令。

源码见 [`server/engine.ts#L349–355`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L349-L355) · `if (input.steer)`

### 为什么第三条消息能先于第二条执行？

假设模型正在核对文件。先按 Enter 发送「写核对报告」，再用 Ctrl + Enter 发送「先检查编码」。输入框上方应把「先检查编码」放在第一条。切换会话再回来，或在同一标签页刷新，仍应看到相同顺序。等编码检查开始，只剩「写核对报告」。

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 提交 | 记录原消息 | PromptQueue 把同一个 UserMessage 对象交给后端并记入等待表。待处理原文合计最多 256,000 个 UTF-16 代码单元，最多 64 条。 | [`server/prompt-queue.ts#L29–43`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/prompt-queue.ts#L29-L43) · `this.pending.set(message, prompt)` |
| 接收 | 移除已执行项 | Pi 和 OpenCode 都把消费的原消息交还 record。这里用对象身份匹配，两个内容相同的请求也能分别出队。 | [`server/prompt-queue.ts#L44–61`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/prompt-queue.ts#L44-L61) · `this.pending.delete(message)` |
| 回传 | 替换队列 | 服务端给插话更高的显示优先级，单条预览最多 240 个 UTF-16 代码单元。页面按返回快照替换等待列表。 | [`web/app.ts#L1079–1094`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L1079-L1094) · `queue = data.queue` |
| 复测 | 跨会话与刷新 | 测试端逐轮放行模拟模型响应，逐个断言切换、刷新、出队和停止后的界面。 | [`test/queue-browser.ts#L80–108`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/queue-browser.ts#L80-L108) · `await expectQueue(next, after)` |

如果一轮用完了步骤仍有消息未被执行，页面会报告「仍有排队消息未执行」。停止或失败也会清空未消费项。仅收到受理回执，不能证明排队的指令已经执行。

源码见 [`server/engine.ts#L439–448`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L439-L448) · `run.queue.size`

### 超时后重试，会不会执行两遍？

浏览器为本次发送分配 requestId。请求出错后，在同一页面保留原文、附件和发送方式再试，使用同一 ID。改过文字、增删附件、切换插话方式，或上次已经成功，都算新请求。手写客户端也要在同一会话内为同一次重试保留 ID，换了指令就换 ID。

源码见 [`web/drafts.ts#L82–103`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/drafts.ts#L82-L103) · `requestId(entry: ChatDraft`

| 服务端看到的状态 | 再次收到相同 ID 时 | 验证方法 |
| --- | --- | --- |
| 原请求正在启动，或已在等待表中 | 直接返回，等待表只占一项 | 重复提交同一条追问 |
| 用户消息与 ID 已经写入同一事务 | 查最近 64 个请求 ID 和会话保留的主请求 ID，命中后跳过 | 重新创建 Engine 后重发已执行的请求 |
| 未被消费就停止或失败 | 等待表随本轮释放，允许重试 | 查看历史，确认没有这条用户消息再补发 |

源码见 [`server/engine.ts#L319–334`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L319-L334) · `this.db.recentPromptIds(id)`

源码见 [`server/store.ts#L107–123`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/store.ts#L107-L123) · `this.put("promptRequests"`

> **注意**　重复请求检查只覆盖同一会话的有限记录。浏览器刷新后不会保留重试 ID。涉及写文件或运行命令时，如果响应丢失，请先查看会话历史和工作区，避免把同一操作当成新请求再发。

### 断线后如何补齐

浏览器重连时拉取全局快照，再请求当前会话历史。数据库只记录已结束的消息，进行中的文本和思考来自活跃对象。连接中断前已经显示的片段可能尚未落盘。

源码见 [`web/transport.ts#L100–105`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/transport.ts#L100-L105) · `source.onopen =`

`history` 一起返回已保存的 messages、正在生成的 live 和尚未处理的 queue。刷新能接回同一个服务进程。进程退出会丢失未执行的队列，重启后之前未结束的会话标为 interrupted。此时检查最后一条已落盘的消息和实际文件，再决定要不要补发。

源码见 [`server/api/sessions.ts#L82–92`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L82-L92) · `history(a) {`

### 怎样修改工作台快捷键？

在左下角进入快捷键页，点修改并按组合键。系统会拒绝与现有操作冲突的键位。可以清除单个绑定，也可以恢复默认。终端激活、中文输入法正在组合或模态框打开时，普通快捷键不会抢走输入。

源码见 [`web/keyboard.ts#L50–66`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/keyboard.ts#L50-L66) · `function saveBinding`

宽屏下可拖动侧栏分隔线，聚焦分隔线后按左右方向键逐步调整。双击分隔线恢复默认宽度。尺寸、快捷键和固定入口仅保存在当前浏览器，切换设备不会自动同步。

### 刷新页面时怎样避免旧消息覆盖新会话？

服务端与浏览器共享事件名和数据类型。事件连接属于当前登录周期。断开连接时，浏览器会撤销旧连接的延时刷新和待绘制的帧。新连接建立后先读取状态，再加载当前会话历史。

源码见 [`shared/events.ts#L4–24`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/shared/events.ts#L4-L24) · `export interface WorkbenchEvents`

源码见 [`web/transport.ts#L100–115`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/transport.ts#L100-L115) · `source.onopen =`

快速在两个会话之间切换时，网络响应可能按相反的顺序返回。loadHistory 同时比对请求序号和会话 ID。即使从 A 切到 B 又切回 A，较早那次 A 的响应也不能覆盖最新的历史。

源码见 [`web/app.ts#L956–972`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L956-L972) · `async function loadHistory`

读取修改记录时，SQLite 按会话筛选并移除 before 和 after，只把补丁和元数据交给页面。撤销时服务端按变更 ID 取出原文与改后文本。不同会话的修改记录各自保留。

源码见 [`server/store.ts#L92–105`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/store.ts#L92-L105) · `changeSummaries(sid:`

源码见 [`web/keyboard.ts#L67–82`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/keyboard.ts#L67-L82) · `function setupResize`

### 任务板提示版本冲突后，怎样确保读到新版本？

点「重新读取最新版本」，会触发一次状态查询。此时，事件流也可能触发另一次查询。客户端记录已经应用的请求序号。如果后一次仍在路上，先用已经返回的结果更新编辑器。如果后一次已经应用，较早的结果就会被忽略。测试把事件触发的请求暂时拦住，检查手动重读能否独立显示 v2。

源码见 [`web/app.ts#L159–171`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L159-L171) · `if (n <= appliedSequence)`

源码见 [`test/team-browser.ts#L47–70`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/team-browser.ts#L47-L70) · `const gate = manual`

[回到目录](#从这里开始)

<a id="http"></a>

## 6. 如何用接口复现一次会话？

工作台使用同源 HTTP JSON。除事件流和静态资源外，业务操作通过 POST 完成。下面的脚本适用于已配置固定 PI_TOKEN 且终端持有同一环境变量的本机服务。不要将真实令牌写入脚本。

### 先从当前项目读取固定令牌

如果已经在当前终端设置了 `PI_TOKEN`，可以跳过这一步。以下脚本只在本机把项目配置读入当前 PowerShell 进程。关闭终端后变量会随之消失。不要在共享日志里输出请求头。

**PowerShell · 在项目根目录执行**

```powershell
$env:PI_TOKEN = node --env-file=.env -p "process.env.PI_TOKEN || ''"
if (-not $env:PI_TOKEN) { throw "项目没有配置固定令牌" }
```

### 创建一次有截止时间的请求

先查看模型清单，例子使用第一个模型。`permission` 设为 `read`，避免这次检查意外修改文件。脚本会创建一条会话并实际使用所选模型。

**PowerShell · 新建只读会话并读取历史**

```powershell
$base = "http://127.0.0.1:8787"
function Invoke-PiOperation([string]$Operation, [hashtable]$Body) {
  Invoke-RestMethod -Uri "$base/api/$Operation" -Method Post -Headers @{
    Authorization = "Bearer $env:PI_TOKEN"
  } -ContentType "application/json; charset=utf-8" -Body ($Body | ConvertTo-Json -Depth 6)
}
$state = Invoke-PiOperation "state" @{}
$state.models | Select-Object id, source, context
$chat = Invoke-PiOperation "new" @{
  space = "default"
  model = $state.models[0].id
  permission = "read"
}
Invoke-PiOperation "prompt" @{
  id = $chat.id
  requestId = [guid]::NewGuid().ToString()
  text = "请只回复 Pi OK"
}
$deadline = (Get-Date).AddMinutes(2)
do {
  Start-Sleep -Milliseconds 500
  $history = Invoke-PiOperation "history" @{ id = $chat.id }
} while ($history.session.status -eq "running" -and (Get-Date) -lt $deadline)
$history.session | Select-Object status, error, steps
$history.messages | Select-Object -Last 1
```

### 请求和事件分别解决什么问题

| 入口 | 输入 | 可观察结果 |
| --- | --- | --- |
| GET /healthz | 无需凭据 | 进程响应。模型可用性需单独探测。 |
| POST /api/state | 空对象 | 工作区、会话、已配置模型、审批列表和任务。 |
| POST /api/new | space、model、permission | 返回会话对象，保存其 id。 |
| POST /api/prompt | id、text、requestId | 空闲会话返回 accepted，完成状态另查 history。 |
| GET /api/events | 已登录的同源客户端 | 流式返回增量、工具、审批、任务变更和完成事件。 |
| POST /api/history | 会话 id | 返回 session、messages、live、changes。 |
| POST /api/answer | 审批 id、ok，可选 answer | 只处理对应的待确认项。先核对关联会话、类型和明细。 |
| POST /api/stop | 会话 id | 中断正在进行的操作。已写入的文件需另行撤销。 |

源码见 [`server/api/sessions.ts#L82–92`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L82-L92) · `history(a) {`

源码见 [`server/api/sessions.ts#L297–300`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L297-L300) · `answer(a) {`

### 失败时保留哪些证据

HTTP 401 先检查登录。HTTP 400 查看 JSON 中的 error 字段。已受理的请求若执行失败，检查 session.status 和 session.error。若尚有待审批项，在界面核对后处理。超过脚本的轮询时限只会停止本地等待，服务端请求可能仍在执行。

源码见 [`server/main.ts#L94–107`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/main.ts#L94-L107) · `path === "/api/events"`

### 调接口最容易混淆的四个 ID

| 拿到的值 | 从哪里找 | 用于什么请求 |
| --- | --- | --- |
| 会话 ID | new 返回对象的 id | prompt、history、stop 的 id，或 jobs 的 sid |
| 审批 ID | state.approvals 中符合目标 sid 的那一项 | 在核对 kind 和 detail 后，answer 的 id |
| 命令 ID | job 的返回值，或模型收到的 job_id | kill 还需要原 space 和 sid，模型用 job_output 取结果 |
| 定时任务 ID | task 的返回值或 state.tasks | taskAction 的 id，和每次执行生成的 session 分开 |

例如，下面的命令只读取上面会话的状态。查不到任务时，先确认你传的是会话 ID。省略 sid 会查询未绑定会话的手动命令。

**PowerShell · 复用上面的函数**

```powershell
$current = Invoke-PiOperation "state" @{}
$current.approvals | Where-Object { $_.sid -eq $chat.id } | Select-Object id,kind
Invoke-PiOperation "jobs" @{ space = $chat.space; sid = $chat.id } |
  Select-Object id,status,code,started,ended
```

源码见 [`server/api/workspace.ts#L22–34`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/workspace.ts#L22-L34) · `function job(`

[回到目录](#从这里开始)

<a id="engine"></a>

## 7. Pi 怎样把模型的 read 请求变成文本？

默认后端为 Pi。工具调用由模型给出名称和参数，Pi 按传入的工具定义执行，得到结果后继续请求模型。本例中的最终编号必须与临时文件的实际内容相符。

### 为什么读一个文件会看到两次助手消息？

第一次请求时，模型知道你想读 `note.txt`，还不知道它的内容。服务把本轮可用工具的名称、用途和参数交给 Pi。模型选中 read 后，Pi 调用本地函数。第二次请求会带上这个函数返回的文本，模型才能组织最后的回答。

1. [提出问题](#start)　用户只写文件名
2. [请求工具](#engine)　模型给出路径
3. [返回文本](#files)　本机读取磁盘
4. [组织回答](#history)　模型引用编号

**消息顺序示意 · 省去时间和用量**

```text
user        请用 read 读取 note.txt，告诉我文件里的编号。
assistant   toolCall  id=read_note  name=read  path=note.txt
toolResult  toolCallId=read_note    text=PI-7284
assistant   文件中的编号是 PI-7284。
```

`toolCallId` 标识一次工具调用。一次回复可以提出多个工具调用，每个结果通过这个字段关联到发起它的调用。`safeHistory` 只把同一条助手消息和紧随其后的工具结果配对。即使其他轮次复用相同的调用 ID，也不会把旧结果配给新请求。一组调用中只要有一项缺少结果，重建的上下文就跳过这一组，原始记录仍留在历史里。

源码见 [`server/context.ts#L8–31`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/context.ts#L8-L31) · `function safeHistory`

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| Engine.run | buildTools | 根据会话、模型和权限建立本轮工具表。 | [`server/engine.ts#L387–390`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L387-L390) · `const tools = await buildTools` |
| createAgent | Pi Agent | 普通兼容端点使用 streamSimple，按顺序执行工具。Codex 另走专用分支。 | [`server/models.ts#L106–120`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/models.ts#L106-L120) · `streamSimple(model, context, params)` |
| 模型请求 | 工作区读取 | read 接受相对路径，按行号和行数截取文本。 | [`server/tools/workspace.ts#L26–37`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/workspace.ts#L26-L37) · `Read a UTF-8 workspace` |
| message_end | SQLite | 保存已结束消息，另发消息事件给客户端。 | [`server/engine.ts#L393–409`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L393-L409) · `this.db.append(id, message, requestId)` |

### 把 read 的参数逐个代入

同一个文件如果有三行，依次是编号、负责人和日期，下面三次读取会得到不同范围。`offset` 从 1 开始计数，内部数组从 0 开始，所以实现先减 1，再限制下界。

| 模型给出的参数 | 读到什么 | 实现细节 |
| --- | --- | --- |
| 只给 path | 从第一行起，最多 500 行 | 默认 offset 为 1 |
| offset=2，limit=1 | 只读负责人 | 从数组下标 1 开始，截取一行 |
| offset=0，limit=0 | 从第一行开始 | 显式 0 按默认范围处理 |
| offset 超过行数 | 工具返回错误 | 提示重试时只传 path |

行数限制发生在文件读入之后。`store.read` 先校验路径和文件类型，文本上限为 2 MiB，检测到零字节就拒绝。即便只要第一行，超限文件仍会失败。普通工具的文本响应还有 30000 个代码单元的上限。

源码见 [`server/store.ts#L212–218`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/store.ts#L212-L218) · `info.size <= (binary`

源码见 [`server/tools/workspace.ts#L35–45`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/workspace.ts#L35-L45) · `const start = Math.max(0, offset`

源码见 [`server/tool.ts#L30–34`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tool.ts#L30-L34) · `JSON.stringify(data ??`

### 接入本地或远程端点

首次创建模型目录时按 PI_MODELS 分割 ID，默认端点来自 PI_BASE_URL。设置 DEEPSEEK_API_KEY 时也读取 Pi 的 DeepSeek 目录。已有模型时不会重新灌入默认值。设置页面支持显式新增、修改和测试连接。

源码见 [`server/models.ts#L14–32`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/models.ts#L14-L32) · `function seedModels`

服务端按模型配置来源选取密钥。修改端点时旧密钥只在地址保持一致时沿用。状态快照去掉模型 key 字段。手工输入的密钥以明文存在 SQLite 中，数据库备份也要保护。

源码见 [`server/models.ts#L73–77`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/models.ts#L73-L77) · `old?.endpoint`

源码见 [`server/api/sessions.ts#L66–69`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L66-L69) · `.map(({ key, ...m })`

### 为什么工具会中途停下

Pi 在 finishTurn 计步。默认上限为 24 步，到达上限且仍有工具结果时记录错误。用户停止会调用 abort。若服务被强制终止，下次启动把原来仍在运行的会话标成 interrupted。

源码见 [`server/pi.ts#L23–29`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/pi.ts#L23-L29) · `finishTurn:`

源码见 [`server/engine.ts#L68–75`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L68-L75) · `status: "interrupted"`

### 同一个问题交给不同模型，哪一步会变？

```mermaid
flowchart LR
  N0["createAgent"]
  N1["Codex 来源"]
  N2["兼容端点"]
  N3["Responses 流"]
  N4["Chat 补全流"]
  N0 --> N1
  N0 --> N2
  N1 --> N3
  N2 --> N4
```

[createAgent](#engine) · [Codex 来源](#codex) · [兼容端点](#engine) · [Responses 流](#codex) · [Chat 补全流](#engine)

箭头表示按模型来源选择调用函数。两条路径都接收相同形状的本轮工具表和已有消息。不同之处在于凭据来源、提供方的请求格式和流式解析。遇到工具参数格式错误，先在轨迹里读模型送来的参数，再决定排查工具还是模型适配。

源码见 [`server/models.ts#L87–103`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/models.ts#L87-L103) · `if (config.source === "codex")`

源码见 [`server/models.ts#L161–180`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/models.ts#L161-L180) · `api: "openai-completions"`

### 换成需要审批的插件，执行顺序有什么不同？

![浏览器发送请求，Pi 将工具表发送给模型，用户批准后 Worker 执行文本统计，工具回执再交给模型](../assets/architecture/sequence.svg)

**架构图 02**　示例使用第 14 章的文本统计插件。实线是请求，横向虚线是回传。读到第 ③ 步时先看审批卡，只有通过第二次实例校验才会发生第 ④ 步。

在普通主会话中启用文本统计，选择标准模式。在输入框选择 /textstats.count 补全，把 Pi 统计加到草稿尾部再发送。以下只追踪空闲会话、模型确实请求工具的情况。HTTP 返回 accepted 表示请求已受理。内容增量、完整消息和整轮完成分别由事件传回。

源码见 [`server/api/sessions.ts#L283–292`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L283-L292) · `prompt(a) {`

模型提出工具请求后，Approvals.ask 把审批保存在内存。approval 事件只通知哪个会话发生变化。网页重新读取状态，从待审批列表取出工具名、参数和审批 ID。点击允许时，/api/answer 使用审批 ID 找到等待中的回调。服务端再次检查实例和适用条件，才向 Worker 发送调用。

源码见 [`web/app.ts#L607–619`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L607-L619) · `const req = state.approvals.find`

源码见 [`server/extensions.ts#L229–242`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extensions.ts#L229-L242) · `await approvals.ask(`

| 你所见的标记 | 由谁使用 | 能据此查到什么 |
| --- | --- | --- |
| sid | 网页和 Engine | 哪条会话应刷新，不能直接拿来批准工具 |
| approval.id | 待审批表 | 一次授权。拒绝、取消或超过 5 分钟会结束这次等待 |
| toolCallId | Pi 消息和工具回执 | 模型请求与结果怎样配对 |
| call | 插件 Worker 与运行时 | 从等待表中找到本次调用，返回结果或错误 |

模型可能在工具失败后仍然给出一段解释。要证明工具运行过，先展开对应的工具消息，核对错误标记和实际返回值，再看最终回复。message 记录单条消息，finished 才表示本轮结束。

源码见 [`server/engine.ts#L393–409`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L393-L409) · `this.db.append(id, message, requestId)`

源码见 [`web/app.ts#L1090–1095`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L1090-L1095) · `async finished(data)`

### 换成 OpenCode 后，谁来读取同一份文件？

![输入框上方选择 OpenCode，下方选择仅可查看与 Codex，工具返回了 note.txt 中的编号](../assets/guide/opencode.png)

**图 3**　这是一次真实的浏览器测试。先确认上方的 OpenCode，再看右下的模型名。展开 read 检查返回内容，实际编号每次运行都会变化。

在运行服务的机器上安装支持 ACP 的 OpenCode CLI。把原生可执行文件的绝对路径写入根目录 .env 的 PI_OPENCODE_BIN，重启服务。Windows 请指向 opencode.exe。示例用 1.19.6。路径有效时，输入框上方的 Pi 菜单会提供 OpenCode，右下角继续选择原来的模型。

在标准模式下设置「仅可查看」，把新编号存到 note.txt，发送「请用 read 读取 note.txt，只回复编号」。对照工具卡和文件内容。待本轮结束后切回 Pi，历史和模型仍在。已有会话记住自己的后端。浏览器还会把最近一次选择用于新草稿。

源码见 [`web/app.ts#L2828–2835`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L2828-L2835) · `if (act === "setBackend")`

源码见 [`server/backends.ts#L12–21`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/backends.ts#L12-L21) · `export function backend`

1. [工作台](#profiles)　装配会话、权限和工具
2. [OpenCode](#engine)　通过 ACP 启动本轮对话
3. [工具桥接](#files)　核对 read 调用并读取文件
4. [工作台](#browser)　保存结果并推送浏览器

ACP 是工作台和 OpenCode 进程交换请求的协议。每次提示都会启动独立的进程。OpenCode 通过模型接口发起下一步请求，通过 MCP 接口调用本轮工具。模型看到原始工具名，CLI 使用本轮分配的别名。两个接口只监听本机回环地址，使用本轮独立令牌。

源码见 [`server/opencode.ts#L127–137`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/opencode.ts#L127-L137) · `const proc = spawn`

源码见 [`server/opencode.ts#L192–211`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/opencode.ts#L192-L211) · `method: "session/new"`

OpenCode 决定何时请求模型、调用哪一个已返回的工具和何时结束。工作台把保存的原始历史、提示及可用工具交给 Pi AI，保留 Codex 的调用标识和图片内容。CLI 不继承工作台的模型密钥，也不导入用户的 OpenCode 登录、内置工具和插件。工作台选择过的模型仍会收到对话和工具内容。

源码见 [`server/opencode-bridge.ts#L225–232`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/opencode-bridge.ts#L225-L232) · `const context = normalizeContext`

源码见 [`server/models.ts#L182–203`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/models.ts#L182-L203) · `export function streamModel`

收到工具请求后，服务端只接受原始模型请求中尚未执行且参数相同的调用。核对后移出待执行列表，再验证参数、执行工作台工具、保存结果。只读会话里如果模型仍然要求 write，这一轮会报错，文件保持不变。切换到修改前询问后，写入请求必须先得到批准。

源码见 [`server/opencode-bridge.ts#L162–181`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/opencode-bridge.ts#L162-L181) · `const index = this.pending.findIndex`

| 看到的结果 | 接下来检查什么 |
| --- | --- |
| 菜单里只有如何启用 | 服务账号能否执行该路径，是否重启并刷新页面 |
| ACP 初始化失败 | 确认 CLI 支持 HTTP MCP 和 --pure，检查回环访问 |
| 工具停止但后台命令还在运行 | 对话和后台作业有各自的生命周期。到后台面板停止对应命令 |
| 切换按钮提示本轮未结束 | 等待结束或停止。运行时服务端会拒绝更换后端 |

**先验证工作台，再发真实请求**

```text
npm run verify-opencode
npm run verify-opencode-real
```

第一条用本机预设模型响应驱动真实 CLI，未配置程序的环境会跳过依赖 CLI 的用例。第二条通过浏览器实际发出模型请求，会产生模型用量。默认使用已配置的 Codex，设置 TEST_MODEL 可改用本机 Ollama。

源码见 [`test/real-opencode.ts#L41–66`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/real-opencode.ts#L41-L66) · `const expected = readFileSync`

> **实测**　在 Windows 上用 OpenCode 1.19.6 分别接入 gpt-6.3-astra 和 qwen2.5:7b。两次都实际调用 read，返回了新文件的随机编号，刷新后保留后端选择并能切回 Pi。

[安装命令、进程时序和 Docker 模板](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/OPENCODE.md)

### 模型启动失败后，为什么还可以切换后端？

运行中的会话由 Engine 独占管理。启动时先保存运行状态和请求标识。准备模型、历史或工具失败也要走同一个收尾方法，释放会话，保存错误，并发送一次 finished。收到停止请求时，准备中的对话在进入后端前检查取消标记，对话和工作流分别调用自己的取消接口。

源码见 [`server/engine.ts#L27–38`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L27-L38) · `type Phase =`

源码见 [`server/engine.ts#L88–120`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L88-L120) · `private begin(`

服务关闭时停止接受新一轮执行，取消正在运行的会话，等待结束后再关闭 MCP 和插件。测试通过删除临时数据库中的示例模型复现启动失败，核对结束事件只有一次，随后重新写入配置，验证可以更改该会话的权限。

源码见 [`server/engine.ts#L73–85`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L73-L85) · `async shutdown()`

源码见 [`test/runtime.test.ts#L50–63`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/runtime.test.ts#L50-L63) · `a failed startup releases`

[启用文本统计并核对返回值](#extensions) · [排查读到旧值的原因](#checks)

[回到目录](#从这里开始)

<a id="profiles"></a>

## 8. 切换模式究竟改变了什么？

预设决定可用工具集合，角色提供额外系统文本，计划模式和权限进一步限制工具。左下角设置中的默认预设用于后续新会话，当前会话在输入区选择。 下表列出内置工具组默认开启时的行为。可以在「插件 → 运行时插件」中缩小某个工具组的生效范围。

源码见 [`shared/catalog.ts#L1–9`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/shared/catalog.ts#L1-L9) · `export const profiles`

| 模式 | 提供的能力 | 与上游的差异 |
| --- | --- | --- |
| 标准 | 工作区、命令、子代理、任务与本地扩展 | 使用 Pi 工具协议 |
| 对话 | 可用的网页工具和显式附件 | 不隐式读取 AGENTS.md |
| 精简 | 文件读写、视觉读取与平台命令 | 模型命令为独立进程 |
| 批量工具 | 额外的 batch_read | 按序完成不超过十个只读操作，不运行 PTC 程序 |
| 扩展开发 | 额外的 create_extension | 只能创建经审批的停用文本扩展 |

### 同一条修改请求，换个权限会怎样？

![输入区的权限菜单有仅可查看、修改前询问、工作区内修改和完全权限](../assets/guide/permissions.png)

**图 4**　输入区左下角选择权限。第一次尝试 edit 时，选「修改前询问」，你可以在写入前逐行看差异。

下面按普通主会话、标准预设和正常执行模式列出结果。试着切换权限和操作类型，观察哪一步会等你确认。这里演示代码规则，不会真的执行命令。

| 会话权限 | 模型的操作 | 结果 | 原因 |
| --- | --- | --- | --- |
| 仅可查看 | 修改 note.txt | edit · 没有这个工具 | 构建本轮工具列表时排除了写入。 |
| 仅可查看 | 运行命令 | Shell · 没有这个工具 | 仅可查看时不提供系统命令。 |
| 修改前询问 | 修改 note.txt | edit · 先看差异 | 确认之后还要检查磁盘内容有没有变化。 |
| 修改前询问 | 运行命令 | Shell · 先看命令 | 同意后命令才会启动。 |
| 工作区内修改 | 修改 note.txt | edit · 可直接写入 | 仍要检查相对路径、旧文本和文件大小。 |
| 工作区内修改 | 运行命令 | Shell · 仍需确认 | 工作区内修改只放开文件写入，命令的权限判断独立。 |
| 完全权限 | 修改 note.txt | edit · 可直接写入 | 内置文件工具仍有路径检查。 |
| 完全权限 | 运行命令 | Shell · 可直接执行 | 命令会继承服务账户的系统权限，只适合受信的隔离环境。 |

源码见 [`server/tools/workspace.ts#L117–122`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/workspace.ts#L117-L122) · `if (s.permission === "ask")`

源码见 [`server/builtins.ts#L68–76`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/builtins.ts#L68-L76) · `if (s.permission !== "full")`

### 工具表是何时确定的？

开始一轮对话时，`buildTools` 会读取会话模式、权限和父会话 ID。计划模式、仅可查看以及子会话都会挡住常规写入和命令。随后还要根据预设筛选。精简预设保留基础文件工具，标准预设才提供下面要用的后台任务工具。

当轮执行期间不能直接切换影响执行的模型、权限或预设。要改变条件，先等当前运行结束，或在确认影响后停止。已经发生的写入仍需单独撤销。

源码见 [`server/api/sessions.ts#L227–232`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L227-L232) · `"backend"`

源码见 [`server/tools/index.ts#L52–66`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/index.ts#L52-L66) · `s.profile === "chat"`

源码见 [`server/builtins.ts#L419–432`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/builtins.ts#L419-L432) · `"batch_read"`

### 从只读计划进入执行

用 /plan on 进入计划模式。回答结束后预览、保存计划或确认开始执行。确认时恢复标准执行状态并继续当前上下文。之前使用完全权限的会话会降为修改前询问。子会话始终屏蔽写文件与命令。

源码见 [`web/app.ts#L2573–2589`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L2573-L2589) · `act === "executePlan"`

源码见 [`server/tools/index.ts#L50–74`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/index.ts#L50-L74) · `const readOnly =`

> **注意**　权限规则作用于模型的工具列表。手工编辑文件、启动程序或在终端输入仍然具有本机服务账户的权限。

[回到目录](#从这里开始)

<a id="files"></a>

## 9. 文件何时真正被改动？

接着第一章操作。确认 `note.txt` 仍然只有一行 `PI-7284`，会话使用标准模式和「修改前询问」。如果自己选了别的编号，把下面的提示换成相同的值。

**发给当前会话**

```text
用 edit 把 note.txt 里的编号改为 PI-9603，保留换行。
```

### 先读懂审批卡，再决定是否写入

![修改文件审批卡，旧行 PI-7284 将替换为 PI-9603，下方是拒绝和允许一次](../assets/guide/approval.png)

**图 5**　① 拒绝会结束这次请求。② 允许一次后，服务重新核对文件，再尝试替换。截图时磁盘里仍是旧编号。

最上方的 `Index` 是目标文件。`---` 和 `+++` 下面的 `@@` 标出修改区间。只看内容行，单个减号开头的是即将移走的旧行，加号开头的是准备写入的新行。看到不认识的路径、整文件被替换或额外改动时，先点「拒绝」。

`edit` 先找一段唯一的原文。原文找不到或出现多次，工具会返回「原文不存在或不唯一」。这时还没生成审批请求。可以让模型重新读取文件，带上足以区分位置的上下文。`write` 则提供完整的目标文本。两者最后都调用同一段保存逻辑。

源码见 [`server/tools/workspace.ts#L133–145`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/workspace.ts#L133-L145) · `Replace one unique exact string`

### 审批期间哪个函数在等？

服务先把文件旧值 `before`、建议新值 `after` 和可读差异 `patch` 放在一起。随后 `Approvals.ask` 创建一个待完成的 Promise，用审批 ID 存入内存中的 pending。浏览器收到事件后查询状态，再画出上面的卡片。

```mermaid
flowchart LR
  N0["建议修改"]
  N1["允许一次"]
  N2["拒绝或超时"]
  N3["旧值相同才写"]
  N4["本次不写入"]
  N0 --> N1
  N0 --> N2
  N1 --> N3
  N1 --> N4
  N2 --> N4
```

[建议修改](#files) · [允许一次](#http) · [拒绝或超时](#access) · [旧值相同才写](#files) · [本次不写入](#checks)

图中箭头表示审批后的可能结果。`POST /api/answer` 根据审批 ID 找到等待中的函数。拒绝、停止或超过五分钟都会使等待失败。即使点了允许，取消信号或旧值冲突仍能阻止这次写入。

源码见 [`server/approvals.ts#L26–38`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/approvals.ts#L26-L38) · `const timer = setTimeout(cancel, 300000)`

源码见 [`server/api/sessions.ts#L297–300`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L297-L300) · `answer(a) {`

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 工具参数 | secure | 按工作区逐段检查绝对路径、父目录、敏感名称和链接。 | [`server/store.ts#L160–181`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/store.ts#L160-L181) · `export function secure` |
| 旧版本 | 差异 | 读取写入前的完整文本，用统一差异格式显示改动。 | [`server/store.ts#L261–276`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/store.ts#L261-L276) · `export function change` |
| 待确认变更 | 审批 | ask 权限等待确认，取消时不得进入文件写入。 | [`server/tools/workspace.ts#L115–124`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/workspace.ts#L115-L124) · `const save = async` |
| 确认 | 替换 | 再次比较磁盘文本，再通过同目录临时文件写入。 | [`server/store.ts#L279–298`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/store.ts#L279-L298) · `export function applyChange` |

### 在变更面板撤销这次修改

![右侧变更页记录 note.txt 的补丁和撤销本次修改按钮](../assets/guide/undo.png)

**图 6**　待本轮结束后打开「变更」。① 撤销这条工具写入。重新打开文件，确认编号回到了 PI-7284。

在上一步选择「允许一次」。本轮结束后先重新打开文件，核实编号已变成 `PI-9603`。服务在 `applyChange` 成功后才新增变更记录。点「撤销本次修改」时，服务用同一个函数反过来做一次比较和写入。

| 操作 | 执行前磁盘必须等于 | 成功后的磁盘 |
| --- | --- | --- |
| 首次批准 | PI-7284 | PI-9603 |
| 在批准前有人改成 PI-1111 | 仍要求 PI-7284 | 冲突，保留 PI-1111 |
| 撤销已批准的修改 | PI-9603 | PI-7284 |
| 撤销前另一个编辑器写入 PI-2222 | 仍要求 PI-9603 | 冲突，保留 PI-2222 |

表中省略了换行。实际比较整个文件，末尾多一行也会影响判定。用工作台编辑器手动保存时，`save` 同样会核对打开时的原文，但不会建立模型工具的撤销记录。

源码见 [`server/api/workspace.ts#L100–106`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/workspace.ts#L100-L106) · `save(a) {`

> **实测**　Edge 演示脚本在审批前读取磁盘，核对原值，再点击允许并检查新值，最后执行撤销并核对原值。固定响应由本机 demo 提供。

源码见 [`test/guide-screens.ts#L202–222`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/guide-screens.ts#L202-L222) · `assert.equal(readFileSync(path, "utf8"), "PI-7284`

### 如何验证冲突保护

在等待审批期间用另一个编辑器改变同一文件，再同意模型写入。文件内容不同会阻止应用旧变更。撤销会交换 before 与 after 做相同检查。撤销模型创建的新文件时，原始 before 为空，符合条件的文件会被删除。

源码见 [`server/api/workspace.ts#L44–56`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/workspace.ts#L44-L56) · `undo(a) {`

> **注意**　这里是文本比较和临时文件替换。没有跨进程文件锁，也没有把文件系统和数据库放进同一事务。Shell、MCP 与手工修改不会自动成为可撤销的模型写入。

### 如何处理输入附件与交付

@ 可以引用工作区文件或同工作区其他会话。Office 格式解包后在浏览器提取段落和单元格，作为文本提供给模型。图片要求选择支持视觉的模型。present 工具确认路径可读后，客户端按文件路径展示预览与下载入口。

源码见 [`web/preview.ts#L20–33`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/preview.ts#L20-L33) · `export function office`

源码见 [`web/app.ts#L2035–2050`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L2035-L2050) · `async function reference`

源码见 [`server/tools/workspace.ts#L17–24`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/workspace.ts#L17-L24) · `Show a workspace deliverable`

PDF 使用浏览器预览。Office 预览不保留原始分页、图表、宏或全部样式。导入与预览都应使用可信文件。

### 为什么会出现另一个编辑器修改的文件？

当工作区根目录有 .git 时，普通可写主会话在执行前后采样 Git 状态，按路径、状态、大小和修改时间比较。在同一个时间窗口内产生的其他进程修改也会显示。每次运行只保留最近的状态差异，审批过的工具写入仍单独留存。

源码见 [`server/worktree.ts#L11–28`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/worktree.ts#L11-L28) · `export async function snapshot`

源码见 [`server/worktree.ts#L62–79`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/worktree.ts#L62-L79) · `export function compare`

Git 采样只保留元数据。超出 2000 条、超时或 Git 不可用时会跳过。子目录工作区、Git 忽略的文件、修改又还原的文件或保留相同时间与大小的修改可能无法检测。它不能替代完整文件备份。

[回到目录](#从这里开始)

<a id="history"></a>

## 10. 搜索、回退和压缩分别保留了什么？

SQLite 使用 WAL 日志模式。records 按类型和 ID 保存 JSON 对象，messages 按会话和递增序号保存消息。工作区在磁盘上，历史、模型列表和任务在数据目录的 pi.sqlite。

源码见 [`server/store.ts#L57–63`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/store.ts#L57-L63) · `this.db = new DatabaseSync`

| 操作 | 保留内容 | 影响范围 |
| --- | --- | --- |
| 分支 | 复制指定范围内的历史 | 独立会话，不复制磁盘快照 |
| 回退 | 保留所选用户消息前的记录 | 清除后续评价、旧压缩边界和错误 |
| 压缩 | 原始消息与前文摘要同时存在 | 下次请求只拼接摘要和边界之后的消息 |
| 归档 | 完整会话 | 通过侧栏筛选重新查看 |
| 导出 | Markdown 或会话 JSON | 下载前检查文件中的敏感内容 |

### 从一个有四条消息的会话推演

第一轮只发过一次问题，历史里却可能有四条记录。第 1 条是用户问题，第 2 条是助手提出的工具调用，第 3 条是工具结果，第 4 条才是回答。回退接口使用从 0 起算的消息下标，不能把界面上的第几轮直接当成下标。

假设此时执行压缩，服务把 `cut` 设为 4，并保存一段摘要。下一轮组装上下文时先放摘要，再拼接从下标 4 开始的新记录。旧工具结果仍在数据库里，所以刷新后还能展开第一轮。

源码见 [`server/context.ts#L94–102`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/context.ts#L94-L102) · `const history = safeHistory`

> **注意**　从某条消息建立分支会复制选定的消息范围。两个会话仍可能指向相同的工作区目录。即使在新分支里修改文件，旧分支随后调用 read 也会读到新的磁盘内容。

源码见 [`server/api/sessions.ts#L249–260`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L249-L260) · `fork(a) {`

源码见 [`server/api/sessions.ts#L261–278`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L261-L278) · `truncate(a) {`

源码见 [`server/engine.ts#L461–481`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L461-L481) · `async compact(`

压缩把已有摘要和新增消息整理为最长 36000 字符的输入。生成期间若消息条数发生变化或会话又在运行，摘要不会写入。压缩存在信息损失，完整记录仍可用于回溯。

### DeepSeek 聊天导入

导入对话框读取 JSON，或从 ZIP 的 chat_sessions 路径选取 JSON。后端从 current_message_id 沿 parent_id 反向遍历，保留问答内容后恢复时间顺序。其他分支、历史工具执行与原始授权不会导入。

源码见 [`server/import.ts#L15–31`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/import.ts#L15-L31) · `export function conversation`

源码见 [`web/preview.ts#L71–83`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/preview.ts#L71-L83) · `async function readChatFiles`

### 用轨迹定位耗时和工具参数

![轨迹页按顺序显示用户、助手、工具 read 和助手四条记录](../assets/guide/trace.png)

**图 7**　① 输入 read 或 toolCallId 缩小范围。② 展开调用核对参数和返回值。示例模型只跑在本机，图中耗时和用量不能作为模型性能参考。

点击会话顶部的「轨迹」。先找到那条问题，再对照第一条助手记录、工具记录和下一条助手记录。工具失败时先检查路径和参数。如果工具已给出正确值，下一条助手记录却报错，应继续查第二次模型请求。

轨迹按用户消息划分轮次。服务端用单调计时器记录模型消息与工具执行起点，在消息结束时保存 durationMs。界面支持关键词检索、折叠和等宽切换。色条是各事件相对长度，不能当成整轮墙钟时间。

源码见 [`server/pi.ts#L30–56`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/pi.ts#L30-L56) · `const starts = new Map`

源码见 [`web/app.ts#L799–813`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L799-L813) · `function trajectory`

[回到目录](#从这里开始)

<a id="team"></a>

## 11. 如何委派子会话，让多个成员共用一张任务板？

先决定谁来看结果。你想自己比对两个模型的答案，可以手动新建只读子会话。你希望主模型接着处理子会话发回的检查结果，可以让它用 subagent 委派。普通独立委派可以指定模型，没指定时先查子会话模型设置，再回落到父模型。

| 你需要的结果 | 选择 | 接下来谁推进 |
| --- | --- | --- |
| 让另一个模型独立读一份文件 | 新建只读子会话 | 你可以直接打开它查看记录 |
| 当前模型边做边等其他结果 | 模型调用 subagent | 子会话完成后回传报告 |
| 先提取内容，再按内容设计测试 | 运行工作流 | 每一步等上一步结束 |
| 把任务次序交给成员看 | 共享任务板 | 成员或你手动改变任务状态 |

源码见 [`server/engine.ts#L221–239`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L221-L239) · `  childSession(`

### 模型如何同时处理委派和主任务？

模型调用 subagent 启动一个独立的只读子会话。subagent_fork 会带入父会话中已经配对的历史消息并沿用父模型。子会话立即得到名称和 ID，模型发起的委派每个主会话最多同时运行六个。工作台顶部点「子会话与工作流」，可以查看、打开或停止正在运行的成员。

源码见 [`server/agents.ts#L49–66`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/agents.ts#L49-L66) · `  start(`

list_agents 返回主会话 lead 和直属成员。send_message 可以给运行中的成员补充要求，也可以让空闲成员再执行一轮。由模型启动的具名成员可向 lead 发送进展。这里限制为一层，不能向另一个主会话的成员发消息。

源码见 [`server/agents.ts#L84–103`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/agents.ts#L84-L103) · `async send(`

主会话用 wait_agent 等待报告，默认 30 秒，范围为 10 秒至 1 小时。用户插话或后台命令结束也能提前结束等待。messages 是本次取到的报告，more 表示还有未读报告。主会话已结束时，未领取的报告可以触发下一轮。报告队列保存在内存，子会话历史保存到数据库。

源码见 [`server/agents.ts#L171–187`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/agents.ts#L171-L187) · `async wait(`

源码见 [`test/app.test.ts#L866–879`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/app.test.ts#L866-L879) · `async fork returns`

### 主会话先结束，子会话的答案会去哪儿？

假设你让名为 `reader` 的成员核对编号。`ChildAgents.start` 检查名称、直属关系和可用名额。它启动独立的 `Engine.run`，随即返回子会话 ID。主会话可以继续处理别的工作。子会话不拥有普通文件写入和执行命令的工具。

```mermaid
flowchart LR
  N0["子会话结束"]
  N1["按父 ID 保存报告"]
  N2["等待者领取"]
  N3["空闲后唤醒"]
  N0 --> N1
  N1 --> N2
  N1 --> N3
```

[子会话结束](#team) · [按父 ID 保存报告](#team) · [等待者领取](#team) · [空闲后唤醒](#terminal)

箭头表示两种取报告的时机。报告先入队，再通知等待者。如果主会话仍忙，自动唤醒会先返回。等它结束后，服务重新检查尚未领取的报告。已经由 `wait_agent` 取出的报告不会再投递一次。

源码见 [`server/agents.ts#L137–149`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/agents.ts#L137-L149) · `private post(`

源码见 [`server/engine.ts#L112–123`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L112-L123) · `setImmediate(() => this.notifyOwner(id))`

手动新建子会话走 `POST /api/child`，页面会切换到子会话。模型工具通过 `ChildAgents` 登记委派和回传。两条路径共享会话存储，手动创建的会话不会因此自动向父模型发一段报告。

源码见 [`server/api/sessions.ts#L96–110`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L96-L110) · `child(a) {`

### 顺序工作流

可以先让第一个子会话整理需求，再让第二个子会话给出测试项。每个步骤启动新子会话，后续步骤得到前面输出的末尾片段。最多六步，有一步未完成便停止。显式启动的工作流会保存各步结果。

源码见 [`server/engine.ts#L285–312`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L285-L312) · `async workflow(`

### 三个任务，为什么第三个还不能认领？

![核对编号正在进行，确认格式可以认领，更新报告在等这两件事，同时提示 reports 目录重叠](../assets/guide/team.png)

**图 8**　核对编号已从 v1 变成 v2。第三项仍为 v1，前置进度为 0 / 2。红字提示两人可能改到同一份报告。

假设你要更新一份交付报告。甲先核对 note.txt 的编号，乙确认报告格式，丙拿到两项结果后再写报告。打开右上角「子会话与工作流」，点「开启团队协作」。已有团队的入口叫「共享任务板」。也可以在输入框发送 /team 打开子会话菜单。

| 操作顺序 | 填写的内容 | 保存后观察哪里 |
| --- | --- | --- |
| 1 · 添加任务 | 标题填「核对 note.txt 当前编号」，写入范围填 reports。保存后点「认领」。 | 第一张卡片变为进行中，负责人显示主会话。 |
| 2 · 再添加任务 | 标题填「确认报告格式」。这一步只读，范围留空。 | 第二项无需等待，可以认领。 |
| 3 · 把两份结果汇总 | 标题填「更新报告中的编号」，范围填 reports/status.md。在前置任务中勾选前两项。 | 卡片显示等待的两个标题，暂时没有认领按钮。 |
| 4 · 交付 | 核对编号后点「完成」。认领并完成第二项，再回来看第三项。 | 前置进度依次为 0 / 2、1 / 2、2 / 2。第三项现在可以认领。 |

点击「被阻塞」只看还在等待的任务。要一边聊天一边追踪进度，打开工作区面板的「会话」页，展开「共享任务」中的一项即可查看说明、负责人和版本。关闭协作需要确认，原有记录保留。已在执行的子会话仍会继续，后续访问任务板时服务会再次检查开关。

源码见 [`web/app.ts#L201–228`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L201-L228) · `function teamActivity()`

源码见 [`web/team-board.ts#L47–76`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/team-board.ts#L47-L76) · `function renderBoard()`

### 就绪、指派与执行分别发生在什么时候？

任务板保存分工，模型在收到消息后才开始新一轮。给 reader 指派任务时，卡片立即显示「进行中」。如果 reader 已经空闲，还要让主模型用 send_message 通知它，或打开该子会话继续提问。等待工具 wait_agent 收到的是成员的报告，单独改卡片状态不会结束等待。

在网页上，点「认领」代表主会话接手。希望成员自己选任务时，可以发给主模型下面这段话。请把 reader 换成 list_agents 中实际存在的成员名。子会话只能读工作区文件，可以在板上回报进度。需要改文件的步骤仍由有写入权限的主会话执行。

**给主模型的示例**

```text
请用 send_message 通知 reader，先用 team_task_list 查找已就绪的「确认报告格式」，再用 team_task_get 读取最新版本。认领后检查格式，完成时更新任务并向我报告。若任务已被别人认领，请不要改派。请等待它的报告。
```

| 动作 | 谁能做 | 保存后的变化 |
| --- | --- | --- |
| claim · 认领 | 团队成员 | 前置全部完成且无人占用时进入进行中，调用者成为负责人。 |
| release · 释放 | 负责人或主会话 | 进行中回到待处理，清空负责人。 |
| complete · 完成 | 负责人或主会话 | 只有进行中能完成，保留负责人。 |
| reopen · 重开 | 负责人或主会话 | 已完成回到待处理，清空负责人。 |
| reassign · 指派或改派 | 主会话 | 指定成员时进入进行中。省略 owner 会退回待处理。 |
| edit · 修改说明 | 负责人或主会话 | 修改标题、说明或写入范围，保留未提供的字段。 |
| set_dependencies · 替换前置列表 | 负责人或主会话 | blocked_by 是完整列表，传空数组即可解除全部依赖。 |
| delete · 删除 | 负责人或主会话 | 先解除下游依赖。删除后列表隐藏，按原 ID 仍可查到 deleted 记录。 |

源码见 [`server/team.ts#L146–185`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/team.ts#L146-L185) · `function transition(`

### 为什么两个成员不能同时领到同一项？

先看版本，再看当前条件。丙打开卡片时拿到 v1。有人改了这张卡片的说明，它就变成 v2。此时丙提交 v1 会被拒绝。另一方面，即使没人改卡片，前置任务被重开也会影响丙能否认领。下面假设丙的任务一直处于未分配、待处理状态。切换条件，看看拿着 v1 点击认领会发生什么。

| 提交前发生的事 | 前置进度 | 结果 | 原因 |
| --- | --- | --- | --- |
| 本项仍是 v1 | 只完成一项 | v1 · 仍被阻塞 | 版本相同，但另一个前置任务还没完成。 |
| 本项仍是 v1 | 两项都完成 | v1 · 认领成功 | 写入负责人，状态改为进行中，本项升到 v2。 |
| 别人已编辑到 v2 | 只完成一项 | v1 · 版本冲突 | 先重新读取 v2。此时还要等另一个前置任务。 |
| 别人已编辑到 v2 | 两项都完成 | v1 · 版本冲突 | 即使两项都完成，也要先核对 v2 的要求，再用新版本认领。 |

网页编辑器保留打开时的版本号。保存被拒绝时，先复制要保留的草稿，再点「重新读取最新版本」，对照新内容重新编辑。该按钮会用服务端的内容替换表单。模型遇到同样的冲突时要重新调用 team_task_get，不能盲目把版本加一。

同一个 Node 服务处理一次修改时，先从 SQLite 读取主会话，核对当前版本、调用者、任务状态和依赖，再把新任务数组写回。检查到保存之间没有异步等待。两位成员同时带着 v1 认领，第一份提交写出 v2，第二份读取到 v2 就会失败。该保证适用于本项目的单服务实例，多进程共享同一数据库没有额外的分布式并发控制。

源码见 [`server/team.ts#L136–145`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/team.ts#L136-L145) · `function forUpdate(`

源码见 [`server/team.ts#L206–234`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/team.ts#L206-L234) · `function openBoard(`

源码见 [`test/app.test.ts#L547–562`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/app.test.ts#L547-L562) · `const races = await Promise.allSettled`

### 为什么完成前置任务后，第三张卡片版本没变？

数据库只存卡片内容和前置任务 ID。是否就绪、还在等谁、与谁的写入范围重叠，都由 inspectBoard 按最新任务表计算。前置完成只修改它自己的版本。若已认领后再重开前置，系统保留下游当前状态，也不会中止正在运行的模型。需要暂停时请主动协调，必要时先释放下游任务。

改依赖时，服务从新增的前置列表开始，沿每一条分支向上找。能走回自己就会形成环。两条分支可以共同依赖同一个上游任务，但同一张卡片不能两次填写同一个直接前置。已删除或不属于本团队的任务不能当作前置。

源码见 [`server/team.ts#L105–131`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/team.ts#L105-L131) · `function validate(board:`

源码见 [`shared/board.ts#L22–47`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/shared/board.ts#L22-L47) · `export function inspectBoard(`

### 范围重叠时要不要停下来？

写入范围记录预计要改的相对路径，每行一项。例如第一张卡写 reports，第三张卡写 reports/status.md，两者可能改到同一文件。前一项正在进行时，第三张卡出现红字。若双方确实会改同一文件，可把先写的任务设为前置，或拆开输出目录。提示本身不会加锁，也不会为只读子会话开放写权限。

| 填写内容 | 识别结果 |
| --- | --- |
| ./reports/ 和 reports | 去掉开头的 ./ 和末尾斜杠，去重后只保留 reports。 |
| reports 与 reports-v2 | 按完整路径段比较，两个目录没有包含关系。 |
| reports 与 reports/status.md | 前者包含后者。只有其他任务正在进行时才会提示，已完成的任务不再提示。 |
| 绝对路径、盘符、.. 或连续斜杠 | 保存失败。路径只表达协作意图，服务不会因此创建目录或扫描文件。 |

源码见 [`server/team.ts#L87–102`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/team.ts#L87-L102) · `function scopes(`

### 网页和模型怎样使用同一张任务板？

标准预设开启团队协作后，Pi 会把四个工具的参数说明发给模型。浏览器通过同名 HTTP 接口进入同一个 teamTask 函数。HTTP 请求体额外携带当前会话 id。模型工具从执行上下文取得调用者，不能在参数里指定自己是主会话。新开团队后若模型正在回答，下一轮会按最新开关装配工具。

| 工具或 POST 接口 | 必填字段 | 读取或写入的内容 |
| --- | --- | --- |
| team_task_create | subject、description | 创建未分配的 v1。可附带 blocked_by 和 write_scopes。 |
| team_task_list | 无 | 可按 status、ready、owner 或 unowned 筛选。owner 与 unowned 不能同时用。每页默认 50 项，上限 100 项，长结果可能提前分页。 |
| team_task_get | task_id | 返回当前 revision、ready、blockedBy、writeScopes 和 writeScopeWarnings。 |
| team_task_update | task_id、expected_revision、action | 按动作更新，成功后返回新版本。owner 填 lead 或 list_agents 返回的名字。 |

**模型工具参数示例 · 按步骤调用，每次读取上一步返回值**

```text
team_task_create  {"subject":"核对编号","description":"核对 note.txt 与报告里的编号"}
team_task_list    {"ready":true,"unowned":true,"limit":10}
team_task_get     {"task_id":"替换成真实任务 ID"}
team_task_update  {"task_id":"替换成真实任务 ID","expected_revision":1,"action":"claim"}
核对文件和报告，满足验收条件后再完成。
team_task_update  {"task_id":"替换成真实任务 ID","expected_revision":2,"action":"complete"}
```

拿到 nextCursor 后，把它作为下一次列表请求的 cursor，保留原来的筛选条件。若列表内容在翻页期间变化，偏移量可能移动，认领前应再次读取任务。每个团队最多保留 256 项未删除任务，已完成也占名额。每张卡的前置项和写入范围分别最多 128 项。

旧对话中的 team_tasks 仍能读列表。主会话的 team_assign 和网页编辑接口 /api/board 更新已有项时必须传入 id 和 revision。编辑表单一次提交说明、范围和全部依赖，只增加一个版本。旧数据中的单项 dependency 在读取时变为 blockedBy 数组，起始版本为 1，下次成功保存任务板时才写回新格式。

源码见 [`server/tools/collaboration.ts#L21–36`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/collaboration.ts#L21-L36) · `...teamTools.map(`

源码见 [`server/api/sessions.ts#L141–152`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/sessions.ts#L141-L152) · `team_task_create(a) {`

源码见 [`server/team.ts#L301–319`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/team.ts#L301-L319) · `const filtered = board.filter(`

源码见 [`shared/board.ts#L4–19`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/shared/board.ts#L4-L19) · `export function boardItems(`

源码见 [`web/team-board.ts#L242–253`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/team-board.ts#L242-L253) · `await api("board",`

### 任务板和会话目标有什么区别？

完成一张卡只会更新分工和依赖。要让同一会话连续执行多轮，可以单独设置目标。

会话目标可自动推进一至五轮。每轮结束都重新检查目标、暂停标记、取消状态、模式、父子关系和步数。暂停目标可阻止下一轮，正在执行的请求需要用停止按钮中断。

源码见 [`server/engine.ts#L428–443`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L428-L443) · `for (let round = 1`

[回到目录](#从这里开始)

<a id="terminal"></a>

## 12. 终端、后台任务和会话有什么关系？

在「终端」输入 `echo PI_TERM_OK`，收起侧栏，再回到终端。之前的输出仍然可见，因为终端进程由服务端维护。交互终端使用伪终端（PTY），它会把浏览器按键交给 Shell，再把 Shell 的输出送回页面。

源码见 [`server/process.ts#L42–59`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/process.ts#L42-L59) · `export class Terminals`

源码见 [`web/terminal.ts#L22–39`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/terminal.ts#L22-L39) · `async function terminal(`

在同一浏览器新开一个标签页并连接这个终端。第二个页面可以接收输出，点「接管输入」后才能输入。服务只把当前 writer 所在连接的输入写给进程。接管会改变 writer，不会新开一个 Shell。

### 终端和后台任务的差别

| 行为 | 交互终端 | 后台命令 |
| --- | --- | --- |
| 通道 | WebSocket 传入按键、列数和行数 | HTTP 启动或模型工具调用 |
| 输出 | 每个终端保留最后 131072 个字符 | 默认保留最后 64000 个字符 |
| 断开 | 无标签页连接后最多再保留 15 分钟 | 可独立运行到结束、超时或手工停止 |
| 权限 | 设备和工作区相同才可连接 | 模型命令按会话权限审批 |

全局最多保留 16 个终端。多个页面可以同时看输出，同一时间只有一个页面能输入。结束终端、撤销对应 Cookie 或服务退出都不能保证再恢复这个进程。

源码见 [`server/process.ts#L112–118`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/process.ts#L112-L118) · `row.buffer =`

源码见 [`server/process.ts#L164–173`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/process.ts#L164-L173) · `if (msg.take)`

### 在任务面板同时看到运行中和失败

![后台任务列表，一条命令读出 PI-7284 并等待，另一条以退出码 7 失败](../assets/guide/jobs.png)

**图 9**　① 运行命令。② 停止仍在运行的命令。下面的退出码 7 是例子故意产生的，便于对照两种状态。

在原会话的右上角打开「工作区面板」，切到「任务」。点「运行命令」，先执行下方第一行。等它退出，再单独运行第二行。两行分两次提交，否则第一行的 exit 会结束整个进程。

**PowerShell · 每次只提交一行**

```powershell
echo CHECK_FAILED; exit 7
Get-Content note.txt; Start-Sleep 45
```

第二条会立刻读出编号，再等待 45 秒。如果你刚撤销了文件改动，应看到 `PI-7284`。在它运行时切换会话，再切回来，点击「停止」。状态会先变为正在停止，再在收到进程关闭回调后变为已取消。

顶部「后台 1/2」表示两条可见记录中还有一条在运行。列表空了，先确认当前会话。如果启动命令时还没有会话，点「查看未绑定任务」。这类任务按工作区查找，模型无法用 `job_list` 读取。

### 怎样从长日志里找出失败原因？

状态切到「已失败」，在搜索框里输入 `CHECK_FAILED`。搜索不区分大小写。任务名命中时仍显示这条任务的输出，只有日志命中时会列出匹配行。清空搜索框就能查看上下文。「复制」和「下载」保存当前面板已收到的全部保留输出，包含搜索隐藏的行。

源码见 [`web/jobs.ts#L42–55`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/jobs.ts#L42-L55) · `const filterLines =`

源码见 [`web/jobs.ts#L198–212`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/jobs.ts#L198-L212) · `download("job-"`

> **注意**　启用「显示时遮盖常见令牌格式」后，搜索、复制与下载会使用相同的遮盖规则。规则无法识别所有秘密。任务标题可能包含命令文本，分享日志和截图前请自行检查。

源码见 [`server/api/workspace.ts#L22–34`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/workspace.ts#L22-L34) · `function job(`

### 三种入口各自用哪个时钟？

| 入口 | 何时返回 | 如何停止 |
| --- | --- | --- |
| 手动命令 | 立即获得 ID，默认 600 秒超时，设置可调 | 面板手动停止或等待超时 |
| 模型的前台命令 | 等待退出，支持后台任务的预设在等待超时后转入后台 | 转入后台前可取消该轮，精简模式超时终止 |
| 模型设置 run_in_background=true | 立即取得 job_id，前台等待上限不再限制运行时长 | 面板停止，或批准 job_kill |

源码见 [`server/jobs.ts#L337–354`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/jobs.ts#L337-L354) · `async execute(`

源码见 [`server/jobs.ts#L372–384`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/jobs.ts#L372-L384) · `if (options.allowPromotion)`

这里有两个单位不同的设置。服务里的默认等待值按秒保存。命令工具的 `timeoutMs` 和取结果工具的 `timeout_ms` 都按毫秒传递，分别控制两次不同的等待。显式后台命令直接拿到 ID，之后等待输出超时并不会杀掉进程。

| 等待发生在哪里 | 发生的事 | 结果 | 原因 |
| --- | --- | --- | --- |
| 手工命令 | 等待超时 | 手工命令 · 请求终止 | 手动任务受命令计时器限制，默认 600 秒。 |
| 手工命令 | 用户点击停止 | 任务面板 · 请求终止 | 收到进程关闭事件后显示已取消。 |
| 模型前台命令 | 等待超时 | 前台命令 · 转到后台或停止 | 标准预设可返回 promoted 和 job_id。精简预设没有后台工具，超时终止。 |
| 模型前台命令 | 用户点击停止 | 对话中的停止 · 取消前台命令 | 这里只讨论尚未转入后台的命令，已转后台的任务需在任务页单独停止。 |
| job_output 等结果 | 等待超时 | 等待输出 · 返回当前状态 | released 为 timeout。即使还在运行，也能取走目前的输出。 |
| job_output 等结果 | 用户点击停止 | 任务面板 · 终止指定命令 | 只停止对话会取消本轮等待，要结束命令本身需在任务面板停止。 |

### 从启动到退出，哪些状态会变？

```mermaid
flowchart LR
  N0["启动进程"]
  N1["前台等待"]
  N2["后台运行"]
  N3["直接返回结果"]
  N4["保留任务 ID"]
  N0 --> N1
  N0 --> N2
  N1 --> N3
  N1 --> N4
  N2 --> N4
```

[启动进程](#terminal) · [前台等待](#engine) · [后台运行](#terminal) · [直接返回结果](#engine) · [保留任务 ID](#terminal)

箭头表示调用方最后拿到哪种返回值。允许转后台时，超时只会把同一条记录的 `attached` 改成 false。原进程继续执行，服务不会把命令重新跑一遍。退出时的 close 回调先检查是否发起过停止，再按退出码区分正常结束和失败。

源码见 [`server/jobs.ts#L308–325`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/jobs.ts#L308-L325) · `child.on("close"`

### 为什么看过页面后，模型还能读到输出？

![模型命令立即返回或转到后台，面板查看、job_output 增量读取、退出通知分别处理](../assets/architecture/jobs.svg)

**架构图 04**　拿到 job_id 后继续查询同一进程。蓝色分支按页面记录的位置续读，紫色分支推进模型的读取位置，绿色虚线表示有条件的通知。

假设命令需要 45 秒，前台等待设为 10 秒，当前模式允许转后台。约第 10 秒收到 promoted 和 job_id，此时再次发起命令可能造成重复写入。到第 20 秒打开面板查看，不会消耗模型的输出。第 45 秒进程退出后，能否自动唤醒模型还要检查会话状态。

源码见 [`server/jobs.ts#L373–393`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/jobs.ts#L373-L393) · `if (result === "timeout" && active(job))`

后台任务完成和子会话报告都可能唤醒主会话。主会话忙时先保留通知，聊天或工作流收尾后，统一由 finish 再检查一次。自动唤醒要求主会话上轮成功且符合权限条件，连续最多三轮。模型命令自然失败时也可以通知，手动命令和主动终止的命令不会产生这种唤醒。

源码见 [`server/engine.ts#L138–155`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L138-L155) · `const notices = this.jobs.takeNotices`

列表按工作区和会话过滤。页面持有自己的日志位置。只有模型在同一会话启动的后台命令，才对 job_list、job_output 和 job_kill 可见。job_list 查看状态，只有 job_output 移动模型的读取位置。正在前台运行的命令在转后台之前不会出现在列表中。

源码见 [`server/jobs.ts#L58–70`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/jobs.ts#L58-L70) · `private visible(`

Windows 使用 PowerShell，Linux 使用 Bash。标准输出和错误输出合并，默认只保留末尾 64000 个 UTF-16 代码单元。模型单次读取最多 18000 个代码单元，转义较多时缩短。gap 表示部分未读内容已被淘汰。more 为真时应继续读取同一个 ID。

源码见 [`server/jobs.ts#L181–197`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/jobs.ts#L181-L197) · `const gap =`

### 用八个字符算一遍读取位置

假设缓冲区最多保存八个字符。`dropped` 是从头部丢掉的长度，`cursor` 是模型下一次读取的绝对位置。这里用英文字符计数，一个字母占一个 UTF-16 代码单元。某些表情占两个，服务会避开它们中间的截断点。

| 动作 | 缓冲区与位置 | 模型能拿到什么 |
| --- | --- | --- |
| 输出 ABCD，模型第一次读取 | ABCD，dropped=0，cursor 从 0 到 4 | ABCD |
| 再输出 EFG，用户在页面点刷新 | ABCDEFG，dropped=0，cursor 仍为 4 | 页面合并显示 ABCDEFG，模型尚未读 EFG |
| 再输出 HIJKLMN | GHIJKLMN，dropped=6，cursor 仍为 4 | E 和 F 在读取前已被淘汰 |
| 模型再次读取 | 起点取 max(0, 4−6)，cursor 更新到 14 | GHIJKLMN，gap=true |
| 无新输出又读一次 | cursor 仍为 14 | 空文本。是否结束要看 job.status |

页面默认只展示最近 16 行。点「展开」能显示服务仍然保留的内容，无法找回已被淘汰的字符。模型看到 `more=true` 时需要继续读取，直到取完整个可用片段。

源码见 [`web/jobs.ts#L73–89`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/jobs.ts#L73-L89) · `expand.hidden = shown.length`

**模型工具 · job_output 参数示例**

```text
{
  "job_id": "替换为当前会话的任务 ID",
  "wait": true,
  "timeout_ms": 30000
}
```

等待默认关闭。开启后最多等 600 秒，未指定时等 30 秒。超时或用户插话会结束本次等待，命令可以继续。模型任务自然结束后，已领取的结果不会再触发通知。未领取的结果在主会话空闲、未归档、上轮成功且允许工具时可触发新模型调用。手动任务和主动停止的命令不会触发这一流程。

源码见 [`server/engine.ts#L135–159`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L135-L159) · `  notifyOwner(`

> **注意**　后台命令与子会话通知共享连续三轮自动唤醒上限。自动唤醒会产生模型用量，写入和命令需确认。终端和手动命令拥有本机进程权限，仅应交给可信用户。

### 后台输出什么时候更新？

Jobs 在同一工作区和会话内合并 120 毫秒内的变化。SSE 的 jobs 事件带回计数，任务面板再通过 POST /api/jobUpdates 取输出。每个面板同时只发一个请求。等待期间来了多条通知，处理完本次结果后再补查一次。事件流重连也会触发检查。

源码见 [`server/jobs.ts#L40–49`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/jobs.ts#L40-L49) · `private changed(`

源码见 [`web/jobs.ts#L163–195`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/jobs.ts#L163-L195) · `const cursors = Object.fromEntries(`

### 初次打开和增量刷新，网络上传的内容有什么不同？

DeepSeek Harness 的 job.follow 允许按单个任务的位置继续读。这个工作台用一个 HTTP 请求提交当前面板中各任务的位置，服务端返回有权查看的任务列表及各自新增的文本。原有 /api/jobs 仍可供需要完整快照的客户端使用。

源码见 [`server/jobs.ts#L71–89`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/jobs.ts#L71-L89) · `const cursor = cursors?.[info.id]`

| 时机 | 服务端返回 | 浏览器动作 |
| --- | --- | --- |
| 第一次查看或重新打开面板 | 每项从 info.dropped 开始，带回尚未淘汰的全文 | 建立本面板的缓存，各任务分别计算下次位置 from + text.length |
| 仍能接上上次位置 | 从已读位置开始的后缀，没变化时 text 为空 | 删掉已淘汰的缓存头部，再拼接后缀。状态和输出均未变时跳过重绘。 |
| 位置过旧、越界或切在一个表情中间 | 回到当前保留区起点，返回有效片段 | 用收到的片段替换旧缓存，显示累计丢弃量。 |
| 任务已被清理 | 返回列表不再包含该 ID | 移除这条任务的行和缓存 |

源码见 [`web/jobs.ts#L108–128`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/jobs.ts#L108-L128) · `const ids = new Set(`

源码见 [`web/jobs.ts#L148–159`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/jobs.ts#L148-L159) · `old.output.slice(`

可以用一组明确的数据检查拼接。把输出上限调到 1,024，先读 400 个 A，再让进程写出 750 个 B 和 END。总长 1,153，前 129 个 A 已被淘汰。页面最终只应出现 271 个 A、750 个 B 和 END。这个例子由真实进程与浏览器共同验证。

源码见 [`test/jobs-browser.ts#L137–159`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/jobs-browser.ts#L137-L159) · `await writeFile(join(service.root`

另一次 Windows 本地 HTTP 对照中，两条命令各输出 48,003 个 ASCII 字符。一个任务只剩 END，另一个已读完。序列化后的完整 JSON 为 96,649 字节，增量 JSON 为 586 字节，减少约 99.4%。数字包含任务元数据，未计 HTTP 头和压缩，仅代表这次续读。首次打开、大量新增输出或重新同步时，响应会更大。

源码见 [`test/job-updates.test.ts#L101–124`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/job-updates.test.ts#L101-L124) · `const bytes = (data: unknown)`

源码见 [`test/jobs-browser.ts#L57–82`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/jobs-browser.ts#L57-L82) · `await open(b.id)`

### 为什么切回旧会话不会显示别人的输出？

打开面板时绑定工作区和会话，切换时移除旧面板。即使 A 的请求比 B 晚返回，旧的根节点已脱离页面，响应就会被忽略。删除工作区之前，若有未绑定会话的命令仍在运行，需要先停止。移除后该工作区的未绑定日志也会释放。

源码见 [`web/jobs.ts#L178–194`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/jobs.ts#L178-L194) · `if (!root.isConnected) return`

> **注意**　后台任务表只存在当前服务进程。刷新浏览器能恢复列表，重启服务不能恢复这些记录。请在停止服务前保留重要输出。达到保留上限后，服务也会清理较早的已结束记录。

[回到目录](#从这里开始)

<a id="automation"></a>

## 13. 自动化任务怎样避免重复启动？

后台任务运行一条操作系统命令。自动化任务保存一条提示词及其执行时间，到期后交给指定的 Pi 会话。可以选择单次、分钟间隔、五段 Cron 或包含时区的日历规则。主服务每两秒扫描一次任务。

源码见 [`server/schedule.ts#L85–104`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/schedule.ts#L85-L104) · `export function nextTime`

源码见 [`server/main.ts#L160–163`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/main.ts#L160-L163) · `engine.automation.tick()`

### 每月最后一个工作日，核对一次编号

![新建自动化任务，选择首次新建之后复用，使用上海时区的 RRULE](../assets/guide/schedule.png)

**图 10**　① 决定下次运行能否看到这次的上下文。② 整段粘贴两行日历规则。保存后，页面会列出下次执行时间。

点左侧「自动化任务」里的「新建」。名称填「每月核对编号」，提示词填「读取 note.txt，报告当前编号」。选同一个工作区和能调用文件工具的模型。将「投递到」设为「首次新建，之后复用」，运行方式选「日历规则 · RRULE」。

下面两行必须一起输入。`DTSTART` 指定起点、时区和本地时刻。`FREQ=MONTHLY` 让每个月各自计算候选日期。`BYDAY` 只选周一到周五，`BYSETPOS=-1` 再从中选最后一个。

**RRULE · 每月最后一个周一至周五，上海时间早上八点**

```text
DTSTART;TZID=Asia/Shanghai:20250901T080000
RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1
```

这里按星期过滤，法定假日和调休需要另行安排。DTSTART 使用 TZID 地区名或结尾带 Z 的 UTC 时间。规则不接受秒级频率，COUNT 上限为 1000，不能与 UNTIL 同时出现。服务器先检查字段，再用 rrule-temporal 计算下一次未来时刻。Cron 单独使用 cron-parser 和对应的时区。

例如，2025 年 9 月的最后一天是周二。测试把当前时刻固定在 9 月 2 日，算出下次是 9 月 30 日上海时间 08:00，换成 UTC 是 00:00。你今天粘贴同一条规则，服务会从今天往后找下一个匹配时刻。

源码见 [`server/schedule.ts#L6–21`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/schedule.ts#L6-L21) · `export function repeat`

源码见 [`test/app.test.ts#L1113–1210`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/app.test.ts#L1113-L1210) · `RRULE respects timezone`

### 任务投递到哪个会话？

| 页面选择 | 模型 target | 上下文 |
| --- | --- | --- |
| 已有会话 | this_session | 模型投给自身，页面可选同一工作区的主会话，沿用它的模型和历史 |
| 首次新建，之后复用 | new_once | 第一次创建独立会话，后续使用保存的目标 ID |
| 每次新建会话 | new | 每次独立执行，历史互不混合 |

源码见 [`server/automation.ts#L83–104`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/automation.ts#L83-L104) · `if (t.target === "this_session")`

源码见 [`web/task-dialog.ts#L4–33`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/task-dialog.ts#L4-L33) · `function taskDialog(`

任务执行前设置 running，避免同一个任务并发。若目标正忙，到期任务保留到目标空闲再执行一次，手动运行会提示正在执行。下一次从实际触发时间往后计算，不逐次补跑漏掉的周期。最后一次执行后任务进入已结束。删除被绑定的会话前，需移除或改投关联任务。

源码见 [`server/automation.ts#L110–137`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/automation.ts#L110-L137) · `async runTask`

### 任务到点时，会话还在忙怎么办？

假设某个任务每五分钟执行一次，目标是已有会话。它本应在 09:00 运行，用户却一直聊到 09:12。下面的时间线按服务持续运行、没有其他并发操作来推演。

| 时刻 | 调度器看到什么 | 记录怎么变 |
| --- | --- | --- |
| 09:00 | 会话在 active 表里 | 保留已到期的 next，留待下次扫描 |
| 09:05 和 09:10 | 目标仍忙 | 继续等待，不创建三个积压会话 |
| 约 09:12 | 首次检测到目标空闲 | 执行一次，分钟间隔从现在起算，下次约为 09:17 |
| 本次执行期间 | 任务的 running 为真 | 轮询跳过该任务，阻止重复启动 |

分钟间隔会随实际触发时刻平移。如果你要求固定在每小时的 00、05、10 分触发，可以使用五段 Cron `*/5 * * * *`。同样在 09:12 补执行一次，Cron 计算出的下次是 09:15。

| 投递方式 | 操作 | 结果 | 原因 |
| --- | --- | --- | --- |
| 已有会话 | 定时到期 | 目标正忙 · 暂缓 | 保留到期时间，等下一次空闲扫描。 |
| 已有会话 | 手动立即运行 | 目标正忙 · 拒绝本次请求 | 原来的自动触发安排保留。 |
| 首次新建，之后复用 | 定时到期 | 首次执行 · 新建独立会话 | 保存 targetSession，再次到期时复用。 |
| 首次新建，之后复用 | 手动立即运行 | 已有空闲目标 · 继续目标会话 | 若尚未到期，立即运行不会消耗未来那一次。 |
| 每次新建会话 | 定时到期 | 本任务空闲 · 新建独立会话 | 每次生成新的会话 ID，任务本身仍然不能并发。 |
| 每次新建会话 | 手动立即运行 | 本任务空闲 · 新建独立会话 | 立即运行成功也会留下执行记录。 |

源码见 [`server/automation.ts#L164–169`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/automation.ts#L164-L169) · `  tick() {`

源码见 [`server/schedule.ts#L108–111`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/schedule.ts#L108-L111) · `return now + task.interval`

### 用两次立即运行验证复用

![同一自动化任务有两条已完成的执行记录，每条都有打开按钮](../assets/guide/receipts.png)

**图 11**　两条记录可以指向同一段会话。这里两次都在同一分钟手动触发，点「打开」可以对照对话。

保存后点播放按钮。等「查看记录」显示 1，再运行一次，等数字变成 2。逐条打开记录。如果选择「首次新建，之后复用」，第二次运行的会话里应能看到第一次的问答。选择「每次新建」时应打开两段不同的会话。

> **实测**　Edge 演示在隔离服务里创建图中的任务并运行两次。脚本核对两条记录的打开按钮，确认它们带有相同的会话 ID。这次验证使用立即运行，没有等待日历日期到来。

源码见 [`test/guide-screens.ts#L275–281`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/guide-screens.ts#L275-L281) · `assert.equal(await records.count()`

对于完全访问的已有会话，自动运行时按修改前询问处理，原权限设置不变。只读和计划限制继续生效。查看记录可回到对应会话，同一目标的重复执行仍分开显示。保留最近 50 条执行记录。重启时重置残留运行标记并记下中断。

源码见 [`server/engine.ts#L321–334`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L321-L334) · `if (source !== "interactive"`

源码见 [`server/automation.ts#L147–160`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/automation.ts#L147-L160) · `task.receipts =`

源码见 [`test/app.test.ts#L1266–1284`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/app.test.ts#L1266-L1284) · `automatic due delivery`

> **提示**　用未来的触发时间保存任务并点两次立即运行，每次等上一轮完成。对比查看记录中的会话 ID，可以检查是否复用。调度器在单个服务内运行，同一数据目录只启动一个实例。

试完记得暂停或删除练习任务。暂停只阻止下一次自动触发，历史会话仍保留。若创建目标或运行前检查失败，服务可能只保存 `task.error`。这时要先看任务行上的错误，不能只看执行记录条数。

源码见 [`server/automation.ts#L157–163`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/automation.ts#L157-L163) · `task.error = e.message`

### 定时投递和委派子会话是同一件事吗？

![自动化由计时器选择目标并记录回执，异步委派由主会话启动子会话并回收报告，团队卡片独立保存](../assets/architecture/delegation.svg)

**架构图 05**　左列按计划投递，右列按会话关系委派。两列都能进入 Engine.run。下面的共享任务板记录分工，给卡片换负责人不会启动子会话。

如果计划是「每周核对编号」，可以让计划把问题投到既有主会话。只有当这轮模型实际调用委派工具时，才会产生新的直属子会话。计划回执记录目标会话这一轮的结果，子会话的报告可能更晚到达。

排查遗漏先看计划的目标和回执，再看子会话名和独立历史，最后查主会话是否已通过 wait_agent 取走报告。若主会话结束时子会话还在运行，等待报告的处理路径与定时器分开。

源码见 [`server/agents.ts#L114–129`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/agents.ts#L114-L129) · `private dispatch(`

源码见 [`server/engine.ts#L321–334`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L321-L334) · `if (source !== "interactive"`

### 自动化任务用哪个后端？

每次新建会话时，任务保存的执行后端和模型会一起传入新会话。选择已有会话时，任务沿用该会话的设置。选择首次新建、之后复用时，修改任务的后端会清除旧的复用目标，下一次运行再创建会话。已生成的历史不会被删除。

源码见 [`server/automation.ts#L93–105`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/automation.ts#L93-L105) · `t.backend = backend(target.backend)`

[子会话与团队任务板](#team) · [后台命令退出通知](#terminal)

[回到目录](#从这里开始)

<a id="extensions"></a>

## 14. 怎样给 Pi 装一个可插拔的工具？

先试一次不用改代码的扩展。打开「插件 → 运行时插件」，找到随附的「文本统计」。首次安装默认停用。确认来源后点击「启用」，卡片里会多出工具名和一条斜杠指令，标准模式下的侧栏也会出现入口。

> **注意**　启用、重载和修改运行中的配置都会执行本机代码。插件使用服务账号的主机权限，可以读文件和访问网络。Worker 用于独立启动、停止和回收实例，无法隔离不可信程序。请先审查代码和依赖。

### 同一个插件，为什么会出现两个名字？

![运行时插件页显示文本统计已启用，侧栏为统计字数，下方列出命令与后台任务、定时任务等可配置工具组](../assets/guide/runtime.png)

**图 12**　示例把 label 改成了「统计字数」，并取消批量工具模式。左侧是网页入口，蓝色标签分别是 Pi 工具名和网页指令。右侧可以配置、重载或停用。

在普通主会话中选标准模式，权限用「修改前询问」或「工作区内修改」。点击侧栏入口，或者在空输入框输入 `/textstats.count` 后按回车。它只填入草稿。补上 `Pi 统计`，检查内容后再发送。此时才会向模型发起请求，可能产生用量。

模型如果请求 `pi__textstats__count`，页面会显示它实际提交的参数。确认 text 只有 `Pi 统计` 再批准。工具默认忽略空白，返回 4 个字符、2 个汉字、1 个非空行。把 includeSpaces 打开再试，字符数变成 5。字符按 Unicode 码点统计，组合表情可能包含多个码点。

源码见 [`server/extensions/textstats/index.ts#L6–18`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extensions/textstats/index.ts#L6-L18) · `const name =`

源码见 [`server/extensions/textstats/index.ts#L28–35`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extensions/textstats/index.ts#L28-L35) · `characters: Array.from`

### 从模板生成自己的 TypeScript 插件

在运行工作台的机器上进入仓库目录。下面的命令复制一份能跑的统计示例，生成新的工具名称和指令。它使用和服务相同的 PI_DATA 配置，默认写到 `.data/extensions/my-count/`。执行时不要覆盖已有插件目录。

**本机终端 · 创建插件**

```text
npm run plugin:new -- my-count
```

目录名同时是插件 ID。首字符为小写字母，后面可以有小写字母、数字和短横线，总长不超过 24 个字符。内置 ID 和已有目录会被拒绝。Docker 模板中，服务使用 /data 数据卷。使用该模板时可在项目目录执行 `docker compose exec pi-web npm run plugin:new -- my-count`。本次只核对了容器文件布局，未启动 Docker。

源码见 [`server/new-extension.ts#L21–34`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/new-extension.ts#L21-L34) · `const dest =`

先原样运行。回到「运行时插件」点「重新扫描」，启用 my-count。在普通主会话输入 `/my-count.count`，草稿中的工具名应变成 `pi__my-count__count`。如果同时开着示例，工具名前缀能区分两个实例。

再把这个模板改成字母大写工具。先停用 my-count。用下面两段代码分别替换目录里的两个文件。index.ts 第一行保留生成器为你的机器写好的 import type 路径。这个例子只接收一个字符串，配置里的 prefix 会出现在结果前面。

**plugin.json · 插件声明**

```text
{
  "id": "my-count",
  "name": "转大写",
  "version": "1.1.0",
  "description": "把输入文本转换为大写。",
  "profiles": [
    "standard"
  ],
  "config": {
    "prefix": "结果 "
  }
}
```

**index.ts · 保留原有的 ExtensionContext 类型导入，替换其余部分**

```text
export default function activate(ctx: ExtensionContext) {
  const name = "pi__" + ctx.id + "__upper"
  ctx.command({
    name: "upper",
    title: "转大写",
    prompt: "请用 " + name + " 转换以下内容。\n"
  })
  ctx.tool({
    name: "upper",
    description: "Convert text to uppercase",
    parameters: { text: { type: "string" } }
  }, ({ text }) => String(ctx.config.prefix) + String(text).toUpperCase())
}
```

保存后重新扫描，再启用 my-count。现在应该看到 `/my-count.upper` 和 `pi__my-count__upper`。发出转换 pi-web 的请求，批准工具调用，展开工具消息检查 `结果 PI-WEB`。这两段代码已在临时目录里实际加载，独立调用返回了 `结果 PI-WEB`。真实模型验收使用的是上面的统计示例。

### 插件能接到哪里？

| 扩展入口 | 输入和作用 | 何时生效 |
| --- | --- | --- |
| plugin.json | id、name、version 和 description 必填。profiles 可限定标准、批量工具、扩展开发三种模式。config 声明最多 24 项字符串、有限数值或布尔值。 | 扫描读取清单和入口文件。配置保存到 SQLite，登录设备可见，避免写入密钥。 |
| ctx.tool | 注册名称、描述、参数和回调。参数支持 string、integer、number、boolean，声明的字段均必填。回调第二个参数有 session、workspace、profile 和 signal。 | 每轮重新组装 Pi 工具表。模型发起调用后逐次确认，即使是完全权限。 |
| ctx.prompt | 追加系统提示词。只放模型需要知道的用法。 | 匹配的下一轮对话。关闭后历史中已有消息不会消失。 |
| ctx.command | 提供 name、title 和 prompt。网页按插件 ID 生成侧栏按钮和斜杠补全。 | 更新后立即刷新。只填入草稿，网页不执行第三方脚本。 |
| ctx.onDispose | 注册停止回调，用于关连接、撤销定时器。 | 正常停用、重载替换或服务正常关闭时按注册逆序执行。强制终止无法保证清理。 |

源码见 [`shared/extensions.ts#L48–58`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/shared/extensions.ts#L48-L58) · `export interface ExtensionContext`

源码见 [`server/extension-worker.ts#L90–102`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extension-worker.ts#L90-L102) · `handlers.set(spec.name`

源码见 [`web/app.ts#L1494–1502`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L1494-L1502) · `function runtimeCommands()`

### 一次工具调用如何穿过工作台

1. [读取清单](#extensions)　发现包和配置
2. [启用](#extensions)　Worker 注册工具
3. [发问](#engine)　按模式装入 Pi
4. [批准](#profiles)　核对参数和实例
5. [回传](#history)　消息进入历史

服务端读取数据目录下的 extensions 和项目随附示例。清单最多 32 KiB，入口文件最多 1 MiB。默认入口为 index.ts，也可在清单把 entry 设为 index.mjs。TypeScript 由 Node 直接擦除类型，别依赖需要转译的语法。服务器不会从会话工作区自动发现代码。

源码见 [`server/extension-catalog.ts#L66–78`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extension-catalog.ts#L66-L78) · `const manifest = file`

每次启用会启动一个 Node Worker。它导入入口并等待默认导出的函数注册完毕，把可序列化的工具说明、提示词和按钮传回主进程。回调函数留在 Worker。一个运行中的插件实例由所有匹配会话共享，有状态工具要按 session 区分数据。

源码见 [`server/extension-worker.ts#L137–149`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extension-worker.ts#L137-L149) · `const mod = await import`

工作台组装会话时检查权限和模式。计划模式、只读权限、子会话、对话模式、精简模式均不注入本地代码插件的工具、快捷指令或提示词。允许使用的会话还要命中插件的模式选项。每次请求会在批准前后检查实例，若期间停用或重载，旧请求不会交给新实例。

源码见 [`shared/extensions.ts#L60–65`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/shared/extensions.ts#L60-L65) · `export function hasExtensionAccess`

源码见 [`server/extensions.ts#L218–236`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extensions.ts#L218-L236) · `const valid = ()`

运行时给每个调用分配序号，按序号把结果送给对应请求。启动最长 7 秒，工具等待 30 秒。取消或超时会向插件发送中止信号。长操作需要主动响应 signal，例如将它传给 fetch。已经写入的文件、已发送的请求无法靠取消撤回。

源码见 [`server/extension-runtime.ts#L108–124`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extension-runtime.ts#L108-L124) · `const call = ++this.sequence`

### 六个内置工具组是怎么拆开的？

内置工具组直接复用工作台的任务、审批和会话服务。引擎逐个调用已选中的工具工厂。停用「命令与后台任务」后，新一轮里不会再提供平台命令和 job 系列工具。任务管理页仍能查看已经启动的进程。关掉定时任务工具也不会暂停已有计划。要停止执行，请单独终止进程或暂停计划。

| ID | 模型能力 | 额外限制 |
| --- | --- | --- |
| shell | pwsh 或 bash 以及 job_list、job_output、job_kill | 精简模式仅保留命令，无法用后台管理工具 |
| schedule | 列出、查看、创建和修改定时任务 | 写操作需要审批 |
| network | web_fetch、web_search | 搜索还需配置搜索服务，受偏好开关控制 |
| batch | batch_read | 仅批量工具模式 |
| creator | create_extension | 仅扩展开发模式，创建经批准的停用文本插件 |
| mcp | 为已启用的服务生成工具 | 服务器进程与工具桥接组有各自的开关 |

源码见 [`server/builtins.ts#L49–61`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/builtins.ts#L49-L61) · `export const builtins`

源码见 [`server/tools/plugins.ts#L11–23`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/plugins.ts#L11-L23) · `for (const plugin of builtins)`

在标准、批量工具和扩展开发主会话中，模型可以用 plugin_list 查看清单，用 plugin_manager 请求启停已发现的插件。即使会话有完全权限，用户仍需逐次批准。这个操作跨会话生效。模型不能通过这个接口上传代码或安装远端包。

源码见 [`server/tools/plugins.ts#L73–104`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/plugins.ts#L73-L104) · `"plugin_manager",`

### 重新扫描、重载和停用分别改变什么？

![扫描读取清单，确认后启动候选 Worker，保存成功才替换实例，启动或保存失败保留旧版](../assets/architecture/reload.svg)

**架构图 03**　从左上角出发，第二行向左读。重载期间旧实例仍能服务。沿红色虚线看失败分支，启动失败不会使新配置在旧实例上生效。

比如你把副本从标准模式改成仅允许批量工具模式，同时写错了入口代码。重新扫描后，卡片会提示磁盘变更。重载失败时标准模式的旧指令仍在，批量工具模式不会提前接管。修复后再次扫描、重载，新一轮才按新模式提供工具。这个例子说明为什么要分别看运行状态、版本提示和生效模式。

源码见 [`test/extensions.test.ts#L116–134`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/extensions.test.ts#L116-L134) · `const originalProfiles =`

| 现象 | 原因 | 处理方法 |
| --- | --- | --- |
| 扫描后仍显示已停用 | 扫描不会执行新插件。 | 核对来源和 ID，手动启用。 |
| 磁盘版本有变化 | 工作台比较 plugin.json 和入口文件的 SHA-256。运行中保留旧实例，服务重启后拒绝自动运行变更版本。 | 检查修改，再点重载。摘要不覆盖其他模块和依赖，需另外审查。 |
| 重载失败但按钮仍能使用 | 新实例注册失败时保留旧实例、原配置和原先的生效模式。 | 先看卡片错误，修正代码后扫描再重载。旧实例在此期间重启后不会从内存恢复。 |
| 运行中但找不到工具 | 开关是服务级的，模型工具表按会话生成。 | 核对会话权限和生效模式，另发一轮。检查工具轨迹，区分没注册和模型没选择。 |
| 想完全移除本地插件 | 停用会回收实例，磁盘文件仍保留。 | 确认停用，将目录移出 extensions 后扫描。历史和已有配置仍保留。 |

源码见 [`server/extension-catalog.ts#L85–91`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extension-catalog.ts#L85-L91) · `const revision = createHash`

源码见 [`server/extensions.ts#L132–147`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extensions.ts#L132-L147) · `private async activate`

源码见 [`server/extension-runtime.ts#L79–88`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/extension-runtime.ts#L79-L88) · `async stop()`

### 与 DeepSeek Harness 的差别

上游通过预设声明插件，用 Plugin Manager 管理 profile 条目、组合包和配置。这里把内置能力拆成 TypeScript 工具工厂，用户插件使用独立 Worker，配置写入本机 SQLite。网页接收声明式指令。已有 Cordis 包不能原样安装，任意浏览器组件、官方插件市场和远程组合包安装尚未接入。

[上游插件管理说明](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/boot/plugin-manager/README.zh.md) · [上游标准预设](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/standard.patch.yml) · [复验插件](#checks)

### 已有文本插件和 MCP 怎样使用？

已有的文本插件和 MCP 仍然从「插件 → 添加插件」管理。发现目录里的条目安装后写入本地数据库，是否固定在侧栏由浏览器单独保存。

| 类别 | 触发方式 | 行为 |
| --- | --- | --- |
| 全局指令 | 启用后发送新请求 | 加入系统提示 |
| 技能 | 输入 / 或由模型读取 | 传入技能文本，可加载工作区 .agents/skills 下的 SKILL.md |
| 角色 | 通过模式菜单或固定入口选择 | 修改会话角色提示 |
| MCP | 探测或允许该工具的会话启动 | 启动指定进程并读取可用工具 |
| 运行时插件 | 「运行时插件」里手动启用，或批准模型的启用请求 | 加载 Node.js 代码，可以注册 Pi 工具、提示词和网页快捷指令 |

源码见 [`shared/catalog.ts#L12–26`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/shared/catalog.ts#L12-L26) · `const catalog`

源码见 [`server/tools/workspace.ts#L69–78`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/workspace.ts#L69-L78) · `Read a workspace skill`

### MCP 握手与执行

MCP 是工作台和外部工具进程之间交换请求的协议。此处使用 stdio，也就是把一行 JSON 写到子进程的标准输入，再从它的标准输出接收结果。先确认命令、参数和执行目录。点击探测就可能启动程序。

1. [连接](#extensions)　按插件与目录找进程
2. [发现](#extensions)　握手并取工具清单
3. [调用](#profiles)　确认参数并发送请求
4. [返回](#engine)　把结果交给 Pi

服务端通过标准输入输出传递 JSON-RPC。先 initialize，再发送初始化完成通知并请求 tools/list。根据工具规格生成 Pi 工具。调用模型请求的 MCP 工具时发送 tools/call。配置中不要直接写入可共享的密钥。

源码见 [`server/process.ts#L274–286`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/process.ts#L274-L286) · `await call("initialize"`

源码见 [`server/builtins.ts#L474–492`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/builtins.ts#L474-L492) · `const name = "mcp__`

### 探测成功，为什么模型仍然用不了？

| 检查点 | 看到什么 | 下一步 |
| --- | --- | --- |
| 加载 | 程序已启动，但没有工具 | 看初始化和列表请求是否超时，确认标准输出只承载协议消息 |
| 暴露给模型 | 插件已启用，但轨迹里没有调用 | 确认 MCP 工具桥接组和具体服务都已启用，再核对预设和权限。工具名形如 mcp__插件名__工具名。 |
| 执行 | 出现等待确认 | 检查参数后再确认，模型请求不会替你同意 |
| 响应 | MCP 已取消或超时 | 先核实外部动作是否已完成，再决定是否重试 |

连接以插件 ID 和当前工作目录组合为键。首次连接会派生子进程，后续连接可复用。每个请求分配递增 ID，回包按 ID 找到等待它的函数。初始化和列表请求各有 10 秒期限，工具执行为 90 秒。超时会发送取消通知并移除等待项，外部程序已经产生的副作用需要另外核实。

源码见 [`server/process.ts#L216–227`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/process.ts#L216-L227) · `const key = spec.id + "@"`

源码见 [`server/process.ts#L240–252`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/process.ts#L240-L252) · `method === "tools/call"`

源码见 [`server/builtins.ts#L489–498`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/builtins.ts#L489-L498) · `const result = await conn.call`

### 网页搜索与查看

设置中支持 SearXNG 请求地址、结果数量、搜索次数和独立开关。查询前显示主机及关键词。网页正文工具要求确认 URL，禁止自动跳转且限制读取量。浏览器面板为单独的 HTTPS 沙盒 iframe，目标站点可拒绝嵌入。

源码见 [`server/builtins.ts#L320–339`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/builtins.ts#L320-L339) · `const endpoint = settings.searchUrl`

> **注意**　仅在本机配置可信 MCP 程序。探测本身已经会启动进程。自动化验证使用测试用 stdio 服务，未代表全部第三方协议或外网搜索服务。

### 搜索网址、读取网页和打开预览的区别

| 目的 | 入口 | 实际发起者 |
| --- | --- | --- |
| 按关键词找链接 | web_search | 服务端向配置的 SearXNG 地址发请求，需启用并配置地址 |
| 把网页正文交给模型 | web_fetch | 服务端请求经确认的地址，拒绝重定向并截取文本 |
| 自己打开网页查看 | 侧栏「浏览器」 | 浏览器在受限框架里打开 HTTPS 页面，网站可能拒绝嵌入 |

[回到目录](#从这里开始)

<a id="checks"></a>

## 15. 怎样区分模型、工具和界面故障？

先运行确定性的本地测试，再让真模型读取随机编号，最后用真实浏览器重做一次。三组验证各自记录证据。

### 按症状选择一个最小检查

例如，你看到模型回答了旧编号。先看旧编号出现在哪一层。若页面的文件编辑器还没保存，工具只能读到磁盘的旧值。若工具已经读到了新值，继续查模型回答。若只有刷新后出现旧值，核实会话 ID 和加载的历史。

| 症状 | 先查什么 | 验证方法 |
| --- | --- | --- |
| 没有工具调用 | 预设、模型能力、提示 | 检查轨迹中是否存在工具名和参数 |
| 有工具、无文本 | 文件路径、读取行号和审批 | 展开工具输入和输出，直接对照文件 |
| 等待很久 | 模型冷启动或待确认请求 | 查看待确认标记以及服务端日志 |
| 刷新后内容不见 | 消息是否结束、数据目录是否变化 | 对比 /api/history 和 SQLite 目录 |
| 终端只读 | 其他标签页持有控制权 | 点击接管输入，再用原标签页复查 |
| 后台记录不见了 | 当前会话、未绑定任务、服务是否重启 | 从原会话打开「任务」，切换未绑定视图。服务重启会清空命令记录 |
| 自动化到了时间没有新会话 | 投递方式、运行中标记和目标状态 | 查看执行记录。复用目标不会每次新建，已有会话忙时要等它空闲 |

[连接不上工作台](#access) · [模型不对](#codex) · [读写冲突](#files) · [任务看不见](#terminal) · [自动化没触发](#automation)

### 哪些测试要连接真实模型？

| 命令 | 会访问什么 | 成功能说明什么 |
| --- | --- | --- |
| npm test | 临时数据库、本机 HTTP 夹具和进程 | 核心接口、状态变化与边界符合测试断言 |
| npm run verify-jobs | Edge、本机测试服务与系统命令 | 会话隔离、停止、退出码、增量传输、输出截断、筛选和下载 |
| npm run verify-chat | Edge、临时工作区、本机模拟响应 | 草稿隔离、失败重试、迟到的回执、刷新后的队列顺序和停止 |
| npm run docs:screens | Edge 和临时演示服务，改写截图目录 | 可复现本书配图，请仅在更新配图时运行 |
| npm run real 或 verify-codex | 当前配置的模型服务 | 模型确实调用 read 并回答本次随机值 |
| npm run smoke 或 verify-write | Edge 与本机 Ollama | 浏览器与模型一起执行操作，覆盖部分完整路径 |

前两项不需要模型账号。下方按可用环境选择命令。涉及真实模型的命令会发送临时测试数据并产生用量。Edge 是默认浏览器，可用 `BROWSER_CHANNEL` 指定已安装的受支持通道。

**PowerShell · 逐级核验**

```powershell
npm run build
npm test
$env:TEST_MODEL = "qwen2.5:7b"
npm run real
$env:TEST_MODEL = "qwen3:8b"
npm run real
npm run smoke
npm run verify-write
npm run verify-jobs
npm run verify-chat
npm run verify-team
npm run verify-extensions
# 已在本机配置 Codex 时
npm run verify-codex
npm run verify-codex-job
npm run verify-codex-team
npm run verify-codex-extension
```

> **实测**　Windows 上配置 OpenCode CLI 后，53 项自动化测试通过。Edge 在隔离工作区验证了后台任务的会话隔离、停止、退出码 7、刷新和停止子会话。浏览器配图脚本还核对了写入前后的磁盘内容和撤销结果。这些检查使用本地预设响应，没有访问真实模型账号。

### 模型调用了 read，为什么回答为空？

曾有一次 Qwen2.5 请求得到空的工具文本。该次未记录参数，不能归因到某一个模型参数。检查代码时发现显式 limit=0 会让原有切片始终为空，已单独修复和回归。现在零值使用默认行数，起点超出文件行数时会提示重试。真模型检查打印 read 参数，仍要求返回文件内真实编号。

源码见 [`server/tools/workspace.ts#L26–45`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tools/workspace.ts#L26-L45) · `Read a UTF-8 workspace`

源码见 [`test/app.test.ts#L368–379`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/app.test.ts#L368-L379) · `a model supplying explicit zero`

### 浏览器和进程级回归

浏览器脚本使用新的临时工作区，安装目录插件、创建自动化、预览 DOCX、验证交互终端回显与重新接管，再核验文件回复、右键菜单、轨迹、反馈和团队板。390 像素宽度的断言检查横向溢出，没有覆盖所有移动设备。

源码见 [`test/browser.ts#L153–160`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/browser.ts#L153-L160) · `const second = await`

源码见 [`test/browser.ts#L234–244`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/browser.ts#L234-L244) · `width: 390`

进程重启测试在相同数据目录重新启动 Node 服务。MCP 使用本机受控 stdio 测试程序。自动化中的 HTTP 模型夹具可以稳定覆盖拒绝、允许、冲突和取消，真实模型通过独立命令验证。

源码见 [`test/app.test.ts#L1011–1022`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/app.test.ts#L1011-L1022) · `restart keeps session history`

源码见 [`test/app.test.ts#L1028–1038`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/app.test.ts#L1028-L1038) · `MCP stdio discovery`

### 审批和撤销能否真正改变磁盘？

真实模型验收脚本使用 Edge 和本机 Qwen3，目标文件为临时工作区的 result.txt。脚本在批准前检查文件尚不存在，批准后对照磁盘里的随机内容，最后从变更面板撤销并检查文件消失。

写入测试选用精简模式和修改前询问。仅在审批类型、文件路径和随机内容符合本次预期时点击对应审批按钮。模型换行、解释性内容或改用其他工具都会导致验证失败。

源码见 [`test/real-write.ts#L44–61`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/real-write.ts#L44-L61) · `assert.equal(req.kind`

### 怎样证明模型确实使用了后台命令？

verify-codex-job 在临时工作区生成随机值。脚本只批准一次与预期完全相同的文件读取命令，检查后台状态、job_id、job_output 返回文本、退出码、最终模型与回答。模型可以拒绝或偏离提示，任一断言失败都会使脚本退出。

源码见 [`test/real-job.ts#L36–45`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/real-job.ts#L36-L45) · `const allow =`

源码见 [`test/real-job.ts#L54–67`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/real-job.ts#L54-L67) · `const jobId =`

### 怎样复验多人认领与版本冲突？

npm test 用本机 HTTP 夹具启动直属子会话，让主会话和子会话同时提交同一版本，要求一次成功、一次冲突。另一项测试写入旧格式数据库，重启后完成前置任务，再重启一次检查下游是否就绪。

源码见 [`test/app.test.ts#L445–471`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/app.test.ts#L445-L471) · `test("legacy single dependencies`

npm run verify-team 在 Edge 中建立三个任务，验证多项前置、范围提醒、筛选、指派和删除。打开编辑页后另一个客户端先保存，浏览器必须拒绝旧版本并保留输入。脚本还会切换到 390 像素视口，核对会话侧栏、关闭和重新开启协作。

源码见 [`test/team-browser.ts#L71–102`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/team-browser.ts#L71-L102) · `await page.locator("#formError")`

npm run verify-codex-team 需要本地已登录的 Codex 和 PI_CODEX_MODEL，会消耗模型额度。脚本只把随机编号放进任务说明，提示中没有答案。实测 gpt-6.3-astra 先列出任务、按 ID 读取，再认领、完成。校验了最终回复中的编号、主会话负责人、completed 状态和 v3。用户界面截图独立生成。

源码见 [`test/real-team.ts#L18–37`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/real-team.ts#L18-L37) · `const code = "TEAM-"`

[返回团队任务板](#team)

### 证明模型确实用了插件

自动化测试会在临时数据目录生成 TypeScript 插件，用落盘记录检查扫描时没有运行代码。它还验证配置错误、重载回退、旧实例清理、重启时的版本校验和审批期间停用。浏览器脚本核对侧栏、斜杠指令、模式筛选和手机布局。

源码见 [`test/extensions.test.ts#L94–108`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/extensions.test.ts#L94-L108) · `test("local TypeScript`

源码见 [`test/app.test.ts#L1121–1134`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/app.test.ts#L1121-L1134) · `test("Pi exposes`

源码见 [`test/extensions-browser.ts#L46–57`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/extensions-browser.ts#L46-L57) · `await action("enable")`

> **实测**　真实模型 gpt-6.3-astra 通过 npm run verify-codex-extension 测试。脚本用随机 label 启用示例，只批准一次参数严格等于 Pi 统计的统计调用，独立核对 4 个字符、2 个汉字、1 行，再检查模型最终回答里有随机值。测试使用临时数据，会产生模型用量。

源码见 [`test/real-extension.ts#L40–49`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/real-extension.ts#L40-L49) · `assert.equal(a.kind`

源码见 [`test/real-extension.ts#L54–67`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/real-extension.ts#L54-L67) · `m.role === "toolResult"`

[回到插件接入](#extensions)

[回到目录](#从这里开始)

<a id="deploy"></a>

## 16. Docker 模板会保存哪些数据？

容器模板采用两阶段构建。构建阶段锁定依赖并编译前端，运行阶段在 Node 24 镜像中使用非 root 用户和 tini。Compose 只在宿主机回环地址发布服务端口，工作区和数据目录各有一个命名卷。

源码见 [`Dockerfile#L1–20`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/Dockerfile#L1-L20) · `FROM node:`

源码见 [`compose.yaml#L6–24`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/compose.yaml#L6-L24) · `ports:`

### 先区分主机目录和容器卷

在项目根目录的 `.env` 配置随机的 `PI_TOKEN`，确认 `.env` 仍被 Git 忽略。宿主机上已有工作台占用 8787 时，给容器单独设置宿主机端口，例如 `PORT=8788`，并同步替换下面的健康检查地址。

```mermaid
flowchart LR
  N0["宿主机端口"]
  N1["容器服务"]
  N2["/data"]
  N3["/workspace"]
  N0 --> N1
  N1 --> N2
  N1 --> N3
```

[宿主机端口](#deploy) · [容器服务](#map) · [/data](#history) · [/workspace](#files)

图左的箭头表示端口转发，右侧两条表示目录挂载。`pi-data` 卷保存数据库，`pi-workspace` 卷保存实际文件。宿主机原有的 `.data` 和 `.workspace` 没有自动映射进来。首次看到空工作区时，先查挂载关系。

当前 Compose 模板传递兼容接口所需的模型地址和密钥，不会自动复制 Codex 登录或宿主机进程环境里的全部变量。下面步骤留给具备 Docker 环境的机器。

**PowerShell · 启动后先保留容器**

```powershell
docker compose up -d --build --wait
docker compose ps
curl.exe -fsS http://127.0.0.1:8787/healthz
```

打开本机服务，输入环境中的令牌。在重启之前创建 demo.txt 和会话，重启之后再次登录检查两者。停止时保留命名卷。服务重新启动后需要重新登录，浏览器 Cookie 无法恢复旧进程的设备表。

**PowerShell · 创建测试会话和文件后执行**

```powershell
docker compose restart
docker compose up -d --wait
docker compose ps
```

重新登录，用相同的工作区打开 `demo.txt`，再从侧栏找到原会话。两项都可见后，测试环境可运行 `docker compose down`。不要带 `-v`，该选项会移除本例的命名卷。

容器默认从 host.docker.internal 访问宿主机模型。若本机模型只允许回环连接，需选择容器能访问的受信端点。容器内 localhost 指向容器自身。已有数据库会保留之前的模型地址。

> **注意**　交付环境没有 Docker 引擎。上面是部署和验收步骤，未执行镜像构建或容器重启。ci/verify.yml 保留为手动模板，未启用 GitHub Actions，也没有扩大 GitHub 授权。

源码见 [`ci/verify.yml#L22–34`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/ci/verify.yml#L22-L34) · `docker compose up`

### 迁移时需要保留哪两份数据？

![浏览器连接 Compose 模板中的单个 Pi 服务，进程状态与 pi-data 和 pi-workspace 两个持久卷分开](../assets/architecture/storage.svg)

**架构图 06**　这是部署模板示意图。虚线内是服务进程的运行状态。左下卷保存数据库和本地插件文件，右下卷保存项目。图中未包含外部模型账号的迁移。

在本机默认配置中，两个卷对应 .data 和 .workspace 两个目录。只迁移 .workspace 能找到项目文件，却不会恢复会话消息、工具回执或计划配置。只迁移 .data 则可能看到旧对话，却找不到当时读取的 note.txt。迁移前停服或做一致性快照，另行保存启动与模型连接配置。

重新启动服务后，旧的运行中会话标为 interrupted，调度记录会清掉运行标记并记下中断。先检查文件、回执和外部动作，再决定是否重新执行。旧设备登录、待审批请求和后台进程控制信息不会从数据库恢复。

源码见 [`server/engine.ts#L68–76`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L68-L76) · `if (s.status === "running")`

### 容器里怎样选择 OpenCode？

默认镜像不打包 CLI。需要一份与容器架构相符、能被 node 用户执行的 Linux 程序。将宿主机上的绝对路径写入 .env 的 OPENCODE_LINUX_BIN，使用下面的覆盖模板。模板会把它只读挂载到容器内。Windows 的 exe 和宿主机的 Codex 登录都不能直接沿用。本次只验证了 YAML 与挂载目标，没有运行容器。

**启用可选后端**

```text
docker compose -f compose.yaml -f compose.opencode.yaml up --build -d
```

源码见 [`compose.opencode.yaml#L4–11`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/compose.opencode.yaml#L4-L11) · `PI_OPENCODE_BIN:`

源码见 [`server/devices.ts#L12–19`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/devices.ts#L12-L19) · `private sessions = new Map`

[回到目录](#从这里开始)

<a id="docs"></a>

## 17. 文档显示空白或「未知文件格式」怎么办？

只想读正文，直接打开 GitHub 上的 docs/README.md。看到「未知文件格式（guide.zip）」时，先退出文件预览。这个提示本身无法判断压缩包是否损坏。下面按你手头的文件和设备选择入口。

| 你在哪里打开 | 下一步 | 正常时会看到什么 |
| --- | --- | --- |
| GitHub 或聊天内置浏览器 | 打开本项目的 docs/README.md，直接向下读 | 18 章目录、截图、示例和源码入口。无需启动工作台。 |
| 已经克隆了仓库 | 用 Edge、Chrome 或其他现代浏览器打开 docs/index.html | 带前言和目录的交互手册。打开本地文件无需登录。 |
| 只想看架构 | 在工作台文档首页选「架构图册 PDF」，或直接打开 docs/architecture.pdf | 六页矢量图。手册的第 2、7、14、12、13、16 章分别有对应原图和解释。 |
| 已启动工作台 | 登录后点「更多 → 使用文档」，在文档首页选「保存单页」 | 下载 pi-dsh-guide.html。只复制这一个文件就能脱机阅读。 |
| 下载到 guide.zip | Windows 右键「全部解压」，macOS 双击解压，再用浏览器打开解压目录中的 index.html | 网页、guide.json、agent-map.json 和默认隐藏的 .nojekyll。后面三个文件不用单独打开。 |
| 下载到项目源码包 | 先解压项目，在项目目录下打开 docs/index.html | 项目根目录还会有 package.json 和 server 等文件。 |
| 登录工作台时返回 401 | 先回到工作台首页登录，再从菜单打开文档 | 登录状态恢复后可下载文件。GitHub 的公开手册与本机工作台分别控制访问。 |

[在线阅读完整正文](https://github.com/baozibz/pi-dsh-web/blob/main/docs/README.md) · [下载 ZIP 原文件](https://raw.githubusercontent.com/baozibz/pi-dsh-web/main/docs/guide.zip)

### 没有工作台，也不想安装解压工具

在一个空目录执行下列 PowerShell 命令，网络正常时会得到一个独立的 HTML 文件。直接把原始地址粘贴到浏览器时，有些浏览器会显示网页源码。下列命令会把内容保存为网页文件。打开后即使断网，也可以看截图和搜索正文。

**PowerShell · 只下载网页**

```powershell
curl.exe -fL https://raw.githubusercontent.com/baozibz/pi-dsh-web/main/docs/index.html -o pi-dsh-guide.html
if ($LASTEXITCODE -eq 0) { Start-Process -FilePath .\pi-dsh-guide.html }
```

### 怎样区分预览器不支持和下载不完整？

如果文件管理器能正常解压，说明你已经拿到了可用的压缩包。不要把导读 ZIP 当成 DeepSeek 聊天记录导入。聊天导入功能会寻找 chat_sessions 目录，手册里没有这个目录。

如果系统也解压失败，先确认下载地址。GitHub 的 /blob/main/ 路径返回文件预览页，把那个网页保存成 .zip 仍然是 HTML。用下面的命令下载原始文件，先列出条目，再在新的临时目录中解压。

**PowerShell · 核对并解压到新目录**

```powershell
$work = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$zip = Join-Path $work.FullName "guide.zip"
curl.exe -fL https://raw.githubusercontent.com/baozibz/pi-dsh-web/main/docs/guide.zip -o $zip
if ($LASTEXITCODE -ne 0) { throw "下载失败，请先检查网络" }
tar.exe -tf $zip
if ($LASTEXITCODE -ne 0) { throw "下载的文件无法识别为压缩包" }
Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $work.FullName "book")
Start-Process -FilePath (Join-Path $work.FullName "book\index.html")
```

登录后，文档首页的三个下载按钮会请求 /docs/download.html、/docs/architecture.pdf 和 /docs/guide.zip。服务端指定附件名称并发送磁盘上的文件。未登录时返回 401 和登录入口。若更新后看不到新按钮，请重新启动服务并刷新文档首页。

源码见 [`server/docs.ts#L36–50`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/docs.ts#L36-L50) · `const data = readFileSync(join(base, "docs"`

源码见 [`test/docs.ts#L44–60`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/docs.ts#L44-L60) · `const save = async`

### 怎样读图和查源码

在工作台或离线 HTML 里点架构图或截图，可在对话框里放大。再次点图切换原始像素大小，按 Esc 关闭。关系图的节点可以跳章。权限、团队任务认领、等待和调度示例用下拉菜单切换条件，所有选择都只在本地改变说明文字。

搜索 `job_output` 可以找到增量读取和验证步骤。搜索 `applyChange` 可以找到旧值比较和撤销。点源码定位会打开固定提交的 GitHub 行号。离线时可先看文件路径和检索短词，项目源码链接需要联网，公开仓库无需登录。

### 如何避免后续只更新其中一种格式

`guide.json` 保存章节、演示条件、图片说明和定位信息。repo-guide 负责导读、搜索、章节跳转、关系图和离线索引。项目脚本再把 PNG 截图和 SVG 架构图嵌入单页，更新 ZIP，并给 GitHub 输出含相对图片链接、Mermaid 图和静态对照表的 Markdown。

源码见 [`scripts/guide-build.ts#L5–13`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/scripts/guide-build.ts#L5-L13) · `const script =`

源码见 [`scripts/guide-figures.ts#L96–111`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/scripts/guide-figures.ts#L96-L111) · `const path = fig.diagram`

只改文字时，用现有截图即可。若界面操作有变化，先运行 `npm run docs:screens`，检查 `assets/guide` 中的目标控件、标号和演示数据，再构建。图片插入位置取自章节的 figures 数组。修改小节标题时也要同步修改其中的 heading。

源码见 [`scripts/guide-markdown.ts#L57–75`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/scripts/guide-markdown.ts#L57-L75) · `function block(`

源码见 [`server/docs.ts#L13–29`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/docs.ts#L13-L29) · `export function serveDocs`

**PowerShell · 使用已安装的 repo-guide**

```powershell
npm run docs:build
npm run docs:check
npm run verify-docs
npm test
```

浏览器测试从工作台菜单进入手册，实际点击三个下载按钮。测试比较下载内容与磁盘文件，读取压缩包里的网页，禁用网络后逐章验证正文、架构图、截图、搜索、跳转和窄屏布局。另一次关闭 JavaScript 检查单页的 18 章正文是否仍可见。服务测试还覆盖了未登录请求、未知路径和下载响应头。

源码见 [`test/docs.ts#L78–93`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/docs.ts#L78-L93) · `for (const doc of [online, offline])`

源码见 [`test/integration.test.ts#L39–55`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/integration.test.ts#L39-L55) · `docs require login`

构建脚本默认在 `~/.codex/skills/repo-guide/scripts/build.py` 查找生成器。其他安装位置可用 `REPO_GUIDE_BUILDER` 指向 build.py。`PYTHON` 可指定解释器。阅读生成好的网页不需要安装 Python 或技能。

源码见 [`test/docs.ts#L97–125`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/test/docs.ts#L97-L125) · `const images = doc.locator`

docs:check 会检查离线网页与 ZIP 是否一致、截图和 Markdown 是否同步、HTML 内部跳转是否有效，并逐条比对源码行号与检索短词。它会核对本地文件和 ZIP 下载地址格式，不会联网探测所有外部网站。

源码见 [`scripts/guide-check.ts#L56–70`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/scripts/guide-check.ts#L56-L70) · `export function checkLinks`

### 怎么同步架构图和 PDF？

六张图的节点、文字和箭头集中在 scripts/guide-diagrams.ts。图册和网页使用同一份 SVG 内容。章内图注和位置在 guide.json 的 figures 数组里，以 diagram 标记区分架构图和操作截图。手册构建会重新生成 SVG，PDF 另用浏览器打印，修改图后要一起更新。

**PowerShell · 修改架构图后依次执行**

```powershell
npm run docs:pdf
npm run docs:build
npm run verify-docs
```

生成 PDF 需要本机安装 Edge 或用 BROWSER_CHANNEL 指定兼容浏览器。脚本会检查文字边界，导出后还要放大看箭头和中文是否清晰。

源码见 [`scripts/guide-diagrams.ts#L805–814`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/scripts/guide-diagrams.ts#L805-L814) · `export const diagrams =`

源码见 [`scripts/guide-pdf.ts#L66–72`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/scripts/guide-pdf.ts#L66-L72) · `await page.pdf(`

[回到目录](#从这里开始)

<a id="replica"></a>

## 18. 如何独立实现并验收同类工作台？

先固定可复现的输入，再实现一条完整路径。建议按下表替换组件。每一步都可以用同一个 note.txt 核验。

| 顺序 | 组件契约 | 最小验收 |
| --- | --- | --- |
| 1 | 会话和消息按稳定 ID 存储 | 重启可读到同一条消息 |
| 2 | 服务接收空间、模型和文本，返回会话 ID | 拒绝不存在的工作区和模型 |
| 3 | Pi 获得模型、历史和经过授权的工具 | read 返回未写在提示里的编号 |
| 4 | SSE 发增量，完整消息独立落盘 | 断线后刷新不丢已完成的工具结果 |
| 5 | 写入前比较旧内容并请求审批 | 拒绝不落盘，外部编辑后不能覆盖 |
| 6 | 接入终端、任务和插件 | 两个标签页不能同时向同一终端写入 |

源码见 [`server/api/index.ts#L20–29`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/api/index.ts#L20-L29) · `async function api(`

源码见 [`server/engine.ts#L319–340`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/engine.ts#L319-L340) · `async run(id:`

### 以新增一个只读工具为例

假设想加一个工具，让模型只看指定文本文件的行数。先约定路径必须相对于工作区，并把空文件、末尾换行和 Windows 换行当作独立测试用例。这里是扩展设计练习，当前工具列表没有这个工具。

**伪代码 · 先确定行数语义**

```text
文本 = read(当前工作区, 相对路径)
若文本为空，返回 0
把 CRLF 统一为 LF
去掉末尾的一个 LF
按 LF 分行并返回数量
```

如果这个能力需要和工作台共享路径检查，可在 server/builtins.ts 声明一个内置工具组，复用 store.read 限制路径和大小。这里的内置工具工厂只在允许写入的主会话路径装配。希望在计划模式也能用的只读工具，还需检查 buildTools 的只读分支。如果只处理用户提供的文本，可以直接用第 14 章的本地插件。

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 注册工具 | 构造调用参数 | 工具名称、参数形状和必填字段决定模型能发出什么请求。 | [`server/tool.ts#L4–21`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tool.ts#L4-L21) · `function tool(` |
| 执行结果 | 文本消息 | 通用适配器把普通返回值序列化，过长时截断。 | [`server/tool.ts#L23–35`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/server/tool.ts#L23-L35) · `const data = await fn` |
| 消息列表 | 可展开结果 | 页面从工具消息读取名字、错误标记和正文。 | [`web/app.ts#L695–704`](https://github.com/baozibz/pi-dsh-web/blob/8879f544156fc0a80ef6363e7f98770a3480a7ee/web/app.ts#L695-L704) · `if (m.role === "toolResult")` |

测试时让同一个夹具分别调用合法文件、缺失文件和被禁止的路径。检查服务返回的内容、历史里对应的工具消息以及浏览器里展开后的文字。这样可以分辨错误来自注册、执行还是渲染。

### 上游行为与本项目的对应关系

上游 Web 装配中的 145 个配置 ID 包含 121 个插入行，也有配置覆盖和禁用项。仓库中的 FEATURES.md 为每一项提供上游行号、适配说明和本地代码入口。配置表无法替代端到端验收，不能把行数换算成功能覆盖率。

本项目使用独立 HTTP 服务、Pi 工具和 TypeScript 页面。第 14 章给出原生插件开发流程。与上游仍有差异的部分包括通用 PTC 运行时、Cordis 包兼容和动态浏览器组件、官方登录、云端同步、远程设备桥接、系统级沙箱和原生 Office 组件。

| DSH 的功能 | Pi 中的实现位置 | 实际使用时的差别 |
| --- | --- | --- |
| 工具装配与预设 | buildTools 按会话生成工具表，createAgent 把它传给 Pi | 加一个工具要同时检查预设筛选和只读分支。启用标准模式不会自动启用所有插件。 |
| 会话内后台工作 | Jobs 按工作区和会话管理进程，notifyOwner 投递完成信息 | 上游分开控制运行中和结束后的保留字节数。Pi 按字符位置保留末尾一段，主会话空闲时处理通知。 |
| 自动化日历与投递 | nextTime 算下一次，runTask 绑定目标，SQLite 保留记录 | 已有会话、首次新建后复用、每次新建均可选。Pi 还提供分钟间隔与 Cron，所有日历组合尚未逐一比对。 |
| 子代理控制 | ChildAgents 维护名称、报告与等待者 | 子会话只读且限直属一层。名称相同的其他主会话成员不能互相发消息。 |
| 团队共享任务 | teamTask 处理四个工具和八个动作，inspectBoard 计算就绪和重叠 | 支持多项前置、版本检查和范围提示。成员限主会话及其直属子会话，使用 SQLite 会话快照，未重放上游的完整事件日志。 |
| Office 处理 | web/preview.ts 在浏览器提取文字和单元格 | 可在页面核对文字，不能要求模型用上游文档工具做格式转换、重算或高保真渲染。 |

例如要把后台任务从内存改为可恢复记录，先分别定义三个结果。重启后能查看历史输出、能识别上次任务被中断、能继续控制原来的进程，这三件事需要不同的验收步骤。当前实现只保证在同一服务进程内刷新后能重新查看。

[官方 Web 配置](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml) · [上游五套预设](https://github.com/deepseek-ai/deepseek-harness/tree/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets) · [本仓库逐项对照](https://github.com/baozibz/pi-dsh-web/blob/main/FEATURES.md) · [核心行为核查与缺口](https://github.com/baozibz/pi-dsh-web/blob/main/CORE-AUDIT.md) · [回到验证](#checks)

### 维护这份导读

源码引用固定到版本。修改实现后，先核对调用点与测试，再更新 guide.json 的 revision、blob 和行号。运行 npm run docs:build 之后按第 17 章复验。离线网页包含源码路径、行号和检索短词，阅读完整源码需打开 GitHub 链接或查看本地仓库。

[维护图解手册](#docs) · [重新做一遍读取实验](#start)

[回到目录](#从这里开始)
