# Pi DSH Web 图解手册

在文件里写一个只有你知道的编号，让 Pi 读出来。接着批准一次修改、撤销它，再让后台命令核对结果。沿途可以看到每一步传了什么、写在哪里，以及出错后该查哪条记录。

[项目首页](../README.md) · [核心差异](../CORE-AUDIT.md) · [功能对照](../FEATURES.md) · [离线版 ZIP](guide.zip) · [导读源文件](../guide.json)

## 从这里开始

本页包含全部章节，可在 GitHub 直接阅读。运行工作台后也可点击「更多 → 使用文档」。离线版需要先解压 guide.zip，用浏览器打开其中的 index.html。使用不执行脚本的预览器时，请直接读本页。

0.1.0 · bf23c7b　第一次使用工作台，先跟着「读出第一个编号」做一遍。想排查故障，按屏幕上的症状查表。准备改代码，从组件图进入感兴趣的模块。

本书对应 Pi DSH Web 的 bf23c7b，功能对照采用 DeepSeek Harness 的 e018ed8。截图来自 Windows 上的临时工作区。图中的 demo 是本机测试服务，用预设回复驱动 Pi，实际调用文件工具和系统进程。Docker、外部搜索服务和第三方扩展需要各自验证。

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
| 11 | 执行机制 | [主会话如何把任务交给另一个模型？](#team) |
| 12 | 执行机制 | [终端、后台任务和会话有什么关系？](#terminal) |
| 13 | 执行机制 | [自动化任务怎样避免重复启动？](#automation) |
| 14 | 执行机制 | [哪些扩展会运行本机程序？](#extensions) |
| 15 | 失败与验证 | [怎样区分模型、工具和界面故障？](#checks) |
| 16 | 失败与验证 | [Docker 模板会保存哪些数据？](#deploy) |
| 17 | 失败与验证 | [打开文档为什么会看到空白页？](#docs) |
| 18 | 复刻与扩展 | [如何独立实现并验收同类工作台？](#replica) |

<a id="start"></a>

## 1. 第一次使用，怎样确认模型真的读到了文件？

在工作区保存一行文字，提问时只告诉模型文件名。等它回答后，分别核对工具返回值和最终回答。即使你关掉页面再回来，也能在会话里查到这次读取。

### 已有工作台可以直接开始

本机服务已经启动时，打开 `http://127.0.0.1:8787/`。遇到登录框，使用项目根目录 `.env` 中的 `PI_TOKEN`。下面的例子使用默认工作区和一个只放练习数据的文件。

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

源码见 [`test/harness.ts#L22–25`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/harness.ts#L22-L25) · `PI-" + randomUUID`

源码见 [`test/real.ts#L36–48`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/real.ts#L36-L48) · `assert.equal(h.session.status`

[真实模型的验证方法](#checks)

[回到目录](#从这里开始)

<a id="map"></a>

## 2. 怎样启动工作台，浏览器背后有哪些组件？

这个仓库可以在没有 DSH 安装目录的机器上独立启动。上游克隆目录用来对照行为。npm 只安装本项目声明的依赖，前端由 esbuild 打包，服务端直接执行可擦除类型的 TypeScript。

### 从仓库启动

准备 Node.js 24.9 或更高的兼容版本，以及已获仓库权限的 GitHub CLI。已有本地仓库时，直接进入项目根目录。

**PowerShell · 获取依赖**

```powershell
gh repo clone baozibz/pi-dsh-web
Set-Location pi-dsh-web
node --version
npm ci
```

| 你准备用什么模型 | 首次启动前 | 启动后 |
| --- | --- | --- |
| 本机已登录的 Codex | 在 .env 设置 PI_CODEX_MODEL | 在新会话选择相同的模型 ID |
| 本机 Ollama | 用 ollama list 找到已安装的可用模型名，填入 PI_MODELS | 模型服务应在 PI_BASE_URL 指定的地址接受请求 |

[Codex 接入与验证](#codex) · [兼容端点和模型目录](#engine)

**PowerShell · 启动与健康检查**

```powershell
npm start
# 保留上面的进程，在另一个终端检查
Invoke-RestMethod http://127.0.0.1:8787/healthz
```

默认情况下，浏览器、接口和文档使用同一个端口。看到 `ok` 为真，说明 Node 进程能够答复请求。下一步仍需验证模型。如果提示端口被占用，先检查原有工作台是否还在运行，避免两个服务同时调度同一数据目录。

### 一次启动分别做了什么

`npm start` 先运行 `prestart`。TypeScript 编译器先检查类型，esbuild 再从 `web/app.ts` 打包出浏览器能执行的 `web/app.js`。Node 直接运行 `server/main.ts`。改过前端源码时记得重新构建，改过服务端代码或环境变量时需要重启服务。

源码见 [`package.json#L13–21`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/package.json#L13-L21) · `"build":`

源码见 [`tsconfig.json#L13–18`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/tsconfig.json#L13-L18) · `erasableSyntaxOnly`

服务先确定工作区根目录和数据目录，建立 SQLite 表，再加载模型并创建 Engine。Engine 持有运行中的会话和审批请求。页面刷新只会重新连接这个进程。重启进程会重建这些内存对象。

源码见 [`server/main.ts#L33–43`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L33-L43) · `const db = new Store`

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

源码见 [`server/main.ts#L581–592`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L581-L592) · `const server = createServer`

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

源码见 [`server/store.ts#L56–61`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/store.ts#L56-L61) · `check(!inside(this.root, this.data)`

> **注意**　tsconfig 开启 strict 和 noImplicitAny，单独关闭了 strictNullChecks 与 useUnknownInCatchVariables。对象在 API 边界仍需要运行时校验。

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

源码见 [`server/main.ts#L46–52`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L46-L52) · `const token = process.env.PI_TOKEN`

源码见 [`server/main.ts#L668–670`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L668-L670) · `process.env.PI_TOKEN ? ""`

### 登录之后，浏览器保存了什么？

客户端读入 URL 片段中的令牌并提交登录。服务返回 HttpOnly、SameSite=Strict 的随机 Cookie。API 也接受使用启动令牌的 Bearer 请求，便于本机脚本测试。

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 地址栏 | 登录请求 | 页面提取链接片段，清理地址栏。手工提交表单也会进入 boot。 | [`web/app.ts#L3761–3766`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L3761-L3766) · `const launchToken =` |
| 登录接口 | 设备表 | 服务校验启动令牌，成功后返回该设备独立的 Cookie。 | [`server/main.ts#L626–630`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L626-L630) · `if (path === "/api/login")` |
| 后续请求 | 认证检查 | 有 Origin 时先比对主机与端口，再检查 Bearer 或设备 Cookie。 | [`server/main.ts#L60–66`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L60-L66) · `function verify(` |

源码见 [`server/devices.ts#L27–38`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/devices.ts#L27-L38) · `login(req:`

### 只让一台设备退出，还是让旧令牌失效？

在左下角的更多菜单打开已连接设备。撤销某条记录会使它的 Cookie 失效，并通知已登记的连接释放资源。服务重启会清空内存中的设备表。只要某人仍持有有效的启动令牌，仍然可以重新登录。

如果担心启动令牌本身已泄露，先等待任务结束，再替换 `.env` 里的值并重启。已有设备需要重新登录。不要在运行中的命令还需要输出时强制重启。

源码见 [`server/devices.ts#L55–61`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/devices.ts#L55-L61) · `revoke(id: string)`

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

源码见 [`test/real.ts#L7–20`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/real.ts#L7-L20) · `const useCodex`

### 为什么列表里还有别的模型？

工作台先读取数据库里的模型目录，再单独登记已启用的 Codex 模型。页面把当前配置的 Codex 排到前面，但已打开的会话有自己的 `model`。换了 `.env` 后，先在新会话验证，再决定要不要切换旧对话。

源码见 [`server/main.ts#L104–111`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L104-L111) · `Number(b.id === process.env.PI_CODEX_MODEL)`

源码见 [`web/app.ts#L3099–3104`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L3099-L3104) · `if (act === "setModel")`

### 从模型配置到调用

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 启动配置 | 本地目录 | 启用时使用 Pi 的模型描述创建数据库记录。只写入元数据。 | [`server/codex.ts#L21–40`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/codex.ts#L21-L40) · `export function configureCodex` |
| Agent | 固定提供方 | 按来源分支，使用 Pi 的 Codex 流式协议和顺序工具执行。 | [`server/models.ts#L87–105`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/models.ts#L87-L105) · `config.source === "codex"` |
| 提供方 | 本地登录 | 每次请求需要凭据时读取本机登录，不在浏览器储存副本。 | [`server/codex.ts#L48–63`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/codex.ts#L48-L63) · `function codexLogin` |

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

源码见 [`web/app.ts#L2397–2410`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L2397-L2410) · `async function send(`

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
| 输入框 | 会话接口 | 首条消息发出前取得新的会话 ID。 | [`web/app.ts#L2430–2437`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L2430-L2437) · `const session = await api("new"` |
| 提示接口 | Engine.run | 空闲会话异步启动。接口返回 accepted，后续状态通过事件发送。 | [`server/main.ts#L317–323`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L317-L323) · `if (engine.active.has(id))` |
| Pi 回调 | 事件流 | 把思考和正文增量区分为两个键。 | [`server/engine.ts#L1252–1260`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1252-L1260) · `e.type === "message_update"` |
| 事件流 | 消息列表 | 只处理当前会话的消息，结束后重新请求历史。 | [`web/app.ts#L1240–1256`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L1240-L1256) · `if (ev === "message")` |

| 页面上的现象 | 收到的事件 | 前端如何处理 |
| --- | --- | --- |
| 助手的正文逐字出现 | delta | 按 text 或 thinking 累加，合并到下一帧绘制 |
| 出现「执行 read」 | tool | 更新当前工具名，等待结果 |
| 出现可以展开的返回值 | message | 把完整消息放进列表，重新绘制对话 |
| 出现「允许一次」 | approval | 重新请求全局状态，从待确认项里选出当前会话的请求 |
| 本轮停止转动 | finished | 清空等待列表，重新取历史及当前变更面板 |

假如你在读取过程中切到会话 B，A 的模型仍继续运行。页面根据 `sid` 过滤对话增量。任务数和审批提示有自己的更新路径，所以你还可以在侧栏看到别的会话正在等你处理。

源码见 [`web/app.ts#L1226–1238`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L1226-L1238) · `if (data.sid !== sid) return`

### 中途插入和追加消息

执行中按普通发送会调用 followUp。Ctrl 加 Enter 使用 steer，在 Pi 可插入的时机提供引导。正在启动、工作流运行中或追加图片时会拒绝不兼容的请求。相同 requestId 可阻止当前会话最后一次主请求的重复提交，不构成全局幂等队列。

源码见 [`server/engine.ts#L1143–1158`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1143-L1158) · `const running = this.active.get(id)`

例如，先让 Pi 检查整个项目，随后补一句「先看 note.txt」。希望下一步就考虑这句话，用 Ctrl + Enter。希望上一件事结束后再开始下一项检查，按 Enter。两者都不会自动撤销已经执行的命令。

源码见 [`server/engine.ts#L1152–1159`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1152-L1159) · `if (input.steer)`

### 断线后如何补齐

浏览器重连时拉取全局快照，再请求当前会话历史。数据库只记录已结束的消息，进行中的文本和思考来自活跃对象。连接中断前已经显示的片段可能尚未落盘。

源码见 [`web/app.ts#L1259–1264`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L1259-L1264) · `source.onopen =`

服务没有把每个增量片段写进数据库。`history` 把已保存的 messages 和内存中的 live 一起返回。刷新能接回尚在运行的同一个进程。若进程已经退出，下一次启动只能看到最后一条已保存消息，并把上次运行标为 interrupted。

源码见 [`server/main.ts#L125–137`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L125-L137) · `case "history":`

### 怎样修改工作台快捷键？

在左下角进入快捷键页，点修改并按组合键。系统会拒绝与现有操作冲突的键位。可以清除单个绑定，也可以恢复默认。终端激活、中文输入法正在组合或模态框打开时，普通快捷键不会抢走输入。

源码见 [`web/keyboard.ts#L50–66`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/keyboard.ts#L50-L66) · `function saveBinding`

宽屏下可拖动侧栏分隔线，聚焦分隔线后按左右方向键逐步调整。双击分隔线恢复默认宽度。尺寸、快捷键和固定入口仅保存在当前浏览器，切换设备不会自动同步。

源码见 [`web/keyboard.ts#L67–82`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/keyboard.ts#L67-L82) · `function setupResize`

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

源码见 [`server/main.ts#L125–138`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L125-L138) · `case "history":`

源码见 [`server/main.ts#L325–331`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L325-L331) · `case "answer":`

### 失败时保留哪些证据

HTTP 401 先检查登录。HTTP 400 查看 JSON 中的 error 字段。已受理的请求若执行失败，检查 session.status 和 session.error。若尚有待审批项，在界面核对后处理。超过脚本的轮询时限只会停止本地等待，服务端请求可能仍在执行。

源码见 [`server/main.ts#L599–612`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L599-L612) · `path === "/api/events"`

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

源码见 [`server/main.ts#L386–397`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L386-L397) · `case "jobs":`

[回到目录](#从这里开始)

<a id="engine"></a>

## 7. Pi 怎样把模型的 read 请求变成文本？

模型只产生工具名和参数。Pi 按传入的工具定义执行，得到结果后继续请求模型。本例中的最终编号必须与临时文件的实际内容相符。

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

`toolCallId` 标识一次工具调用。一次回复可以提出多个工具调用，每个结果通过这个字段关联到发起它的调用。`safeHistory` 先收集已有的结果 ID。重建上下文时，如果一条助手消息包含找不到结果的调用，它会被整条过滤。原始记录仍留在历史里。

源码见 [`server/engine.ts#L83–95`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L83-L95) · `function safeHistory`

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| Engine.run | Engine.tools | 根据会话、模型和权限建立本轮工具表。 | [`server/engine.ts#L1230–1236`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1230-L1236) · `const tools = await this.tools` |
| createAgent | Pi Agent | 普通兼容端点使用 streamSimple，按顺序执行工具。Codex 另走专用分支。 | [`server/models.ts#L133–147`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/models.ts#L133-L147) · `streamSimple(model, context, params)` |
| 模型请求 | 工作区读取 | read 接受相对路径，按行号和行数截取文本。 | [`server/engine.ts#L473–484`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L473-L484) · `Read a UTF-8 workspace` |
| message_end | SQLite | 保存已结束消息，另发消息事件给客户端。 | [`server/engine.ts#L1276–1280`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1276-L1280) · `this.db.append(id, record)` |

### 把 read 的参数逐个代入

同一个文件如果有三行，依次是编号、负责人和日期，下面三次读取会得到不同范围。`offset` 从 1 开始计数，内部数组从 0 开始，所以实现先减 1，再限制下界。

| 模型给出的参数 | 读到什么 | 实现细节 |
| --- | --- | --- |
| 只给 path | 从第一行起，最多 500 行 | 默认 offset 为 1 |
| offset=2，limit=1 | 只读负责人 | 从数组下标 1 开始，截取一行 |
| offset=0，limit=0 | 从第一行开始 | 显式 0 按默认范围处理 |
| offset 超过行数 | 工具返回错误 | 提示重试时只传 path |

行数限制发生在文件读入之后。`store.read` 先校验路径和文件类型，文本上限为 2 MiB，检测到零字节就拒绝。即便只要第一行，超限文件仍会失败。普通工具的文本响应还有 30000 个代码单元的上限。

源码见 [`server/store.ts#L178–184`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/store.ts#L178-L184) · `info.size <= (binary`

源码见 [`server/engine.ts#L482–492`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L482-L492) · `const start = Math.max(0, offset`

源码见 [`server/engine.ts#L74–78`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L74-L78) · `JSON.stringify(data ??`

### 接入本地或远程端点

首次创建模型目录时按 PI_MODELS 分割 ID，默认端点来自 PI_BASE_URL。设置 DEEPSEEK_API_KEY 时也读取 Pi 的 DeepSeek 目录。已有模型时不会重新灌入默认值。设置页面支持显式新增、修改和测试连接。

源码见 [`server/models.ts#L14–32`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/models.ts#L14-L32) · `function seedModels`

服务端按模型配置来源选取密钥。修改端点时旧密钥只在地址保持一致时沿用。状态快照去掉模型 key 字段。手工输入的密钥以明文存在 SQLite 中，数据库备份也要保护。

源码见 [`server/models.ts#L73–77`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/models.ts#L73-L77) · `old?.endpoint`

源码见 [`server/main.ts#L107–110`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L107-L110) · `.map(({ key, ...m })`

### 为什么工具会中途停下

finishTurn 计步。默认上限为 24 步，到达上限且仍有工具结果时记录错误。用户停止会调用 abort。若服务被强制终止，下次启动把原来仍在运行的会话标成 interrupted。

源码见 [`server/engine.ts#L1237–1245`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1237-L1245) · `finishTurn:`

源码见 [`server/engine.ts#L121–128`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L121-L128) · `status: "interrupted"`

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

源码见 [`server/models.ts#L87–103`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/models.ts#L87-L103) · `if (config.source === "codex")`

源码见 [`server/models.ts#L116–131`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/models.ts#L116-L131) · `api: "openai-completions"`

[回到目录](#从这里开始)

<a id="profiles"></a>

## 8. 切换模式究竟改变了什么？

预设决定可用工具集合，角色提供额外系统文本，计划模式和权限进一步限制工具。左下角设置中的默认预设用于后续新会话，当前会话在输入区选择。

源码见 [`shared/catalog.ts#L1–9`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/shared/catalog.ts#L1-L9) · `export const profiles`

| 模式 | 提供的能力 | 与上游的差异 |
| --- | --- | --- |
| 标准 | 工作区、命令、子代理、任务与本地扩展 | 使用 Pi 工具协议 |
| 对话 | 可用的网页工具和显式附件 | 不隐式读取 AGENTS.md |
| 精简 | 文件读写、视觉读取与平台命令 | 模型命令为独立进程 |
| 批量工具 | 额外的 batch_read | 按序完成不超过十个只读操作，不运行 PTC 程序 |
| 扩展开发 | 额外的 create_extension | 只能创建经审批的停用文本扩展 |

### 同一条修改请求，换个权限会怎样？

![输入区的权限菜单有仅可查看、修改前询问、工作区内修改和完全权限](../assets/guide/permissions.png)

**图 3**　输入区左下角选择权限。第一次尝试 edit 时，选「修改前询问」，你可以在写入前逐行看差异。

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

源码见 [`server/engine.ts#L454–459`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L454-L459) · `if (s.permission === "ask")`

源码见 [`server/engine.ts#L657–665`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L657-L665) · `if (s.permission !== "full")`

### 工具表是何时确定的？

开始一轮对话时，`Engine.tools` 会读取会话模式、权限和父会话 ID。计划模式、仅可查看以及子会话都会挡住常规写入和命令。随后还要根据预设筛选。精简预设保留基础文件工具，标准预设才提供下面要用的后台任务工具。

当轮执行期间不能直接切换影响执行的模型、权限或预设。要改变条件，先等当前运行结束，或在确认影响后停止。已经发生的写入仍需单独撤销。

源码见 [`server/main.ts#L245–250`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L245-L250) · `["model", "permission", "mode"`

源码见 [`server/engine.ts#L956–965`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L956-L965) · `s.profile === "chat"`

源码见 [`server/engine.ts#L1046–1059`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1046-L1059) · `"batch_read"`

### 从只读计划进入执行

用 /plan on 进入计划模式。回答结束后预览、保存计划或确认开始执行。确认时恢复标准执行状态并继续当前上下文。之前使用完全权限的会话会降为修改前询问。子会话始终屏蔽写文件与命令。

源码见 [`web/app.ts#L2816–2832`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L2816-L2832) · `act === "executePlan"`

源码见 [`server/engine.ts#L451–460`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L451-L460) · `const readOnly =`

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

**图 4**　① 拒绝会结束这次请求。② 允许一次后，服务重新核对文件，再尝试替换。截图时磁盘里仍是旧编号。

最上方的 `Index` 是目标文件。`---` 和 `+++` 下面的 `@@` 标出修改区间。只看内容行，单个减号开头的是即将移走的旧行，加号开头的是准备写入的新行。看到不认识的路径、整文件被替换或额外改动时，先点「拒绝」。

`edit` 先找一段唯一的原文。原文找不到或出现多次，工具会返回「原文不存在或不唯一」。这时还没生成审批请求。可以让模型重新读取文件，带上足以区分位置的上下文。`write` 则提供完整的目标文本。两者最后都调用同一段保存逻辑。

源码见 [`server/engine.ts#L630–642`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L630-L642) · `Replace one unique exact string`

### 审批期间哪个函数在等？

服务先把文件旧值 `before`、建议新值 `after` 和可读差异 `patch` 放在一起。随后 `Engine.ask` 创建一个待完成的 Promise，用审批 ID 存入内存中的 pending。浏览器收到事件后查询状态，再画出上面的卡片。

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

源码见 [`server/engine.ts#L330–342`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L330-L342) · `const timer = setTimeout(cancel, 300000)`

源码见 [`server/main.ts#L325–330`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L325-L330) · `case "answer":`

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 工具参数 | secure | 按工作区逐段检查绝对路径、父目录、敏感名称和链接。 | [`server/store.ts#L126–147`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/store.ts#L126-L147) · `export function secure` |
| 旧版本 | 差异 | 读取写入前的完整文本，用统一差异格式显示改动。 | [`server/store.ts#L227–242`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/store.ts#L227-L242) · `export function change` |
| 待确认变更 | 审批 | ask 权限等待确认，取消时不得进入文件写入。 | [`server/engine.ts#L452–461`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L452-L461) · `const save = async` |
| 确认 | 替换 | 再次比较磁盘文本，再通过同目录临时文件写入。 | [`server/store.ts#L245–264`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/store.ts#L245-L264) · `export function applyChange` |

### 在变更面板撤销这次修改

![右侧变更页记录 note.txt 的补丁和撤销本次修改按钮](../assets/guide/undo.png)

**图 5**　待本轮结束后打开「变更」。① 撤销这条工具写入。重新打开文件，确认编号回到了 PI-7284。

在上一步选择「允许一次」。本轮结束后先重新打开文件，核实编号已变成 `PI-9603`。服务在 `applyChange` 成功后才新增变更记录。点「撤销本次修改」时，服务用同一个函数反过来做一次比较和写入。

| 操作 | 执行前磁盘必须等于 | 成功后的磁盘 |
| --- | --- | --- |
| 首次批准 | PI-7284 | PI-9603 |
| 在批准前有人改成 PI-1111 | 仍要求 PI-7284 | 冲突，保留 PI-1111 |
| 撤销已批准的修改 | PI-9603 | PI-7284 |
| 撤销前另一个编辑器写入 PI-2222 | 仍要求 PI-9603 | 冲突，保留 PI-2222 |

表中省略了换行。实际比较整个文件，末尾多一行也会影响判定。用工作台编辑器手动保存时，`save` 同样会核对打开时的原文，但不会建立模型工具的撤销记录。

源码见 [`server/main.ts#L376–381`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L376-L381) · `case "save":`

> **实测**　Edge 演示脚本在审批前读取磁盘，核对原值，再点击允许并检查新值，最后执行撤销并核对原值。固定响应由本机 demo 提供。

源码见 [`test/guide-screens.ts#L199–219`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/guide-screens.ts#L199-L219) · `assert.equal(readFileSync(path, "utf8"), "PI-7284`

### 如何验证冲突保护

在等待审批期间用另一个编辑器改变同一文件，再同意模型写入。文件内容不同会阻止应用旧变更。撤销会交换 before 与 after 做相同检查。撤销模型创建的新文件时，原始 before 为空，符合条件的文件会被删除。

源码见 [`server/main.ts#L331–342`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L331-L342) · `case "undo":`

> **注意**　这里是文本比较和临时文件替换。没有跨进程文件锁，也没有把文件系统和数据库放进同一事务。Shell、MCP 与手工修改不会自动成为可撤销的模型写入。

### 如何处理输入附件与交付

@ 可以引用工作区文件或同工作区其他会话。Office 格式解包后在浏览器提取段落和单元格，作为文本提供给模型。图片要求选择支持视觉的模型。present 工具确认路径可读后，客户端按文件路径展示预览与下载入口。

源码见 [`web/preview.ts#L20–33`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/preview.ts#L20-L33) · `export function office`

源码见 [`web/app.ts#L2310–2323`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L2310-L2323) · `async function reference`

源码见 [`server/engine.ts#L464–471`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L464-L471) · `Show a workspace deliverable`

PDF 使用浏览器预览。Office 预览不保留原始分页、图表、宏或全部样式。导入与预览都应使用可信文件。

### 为什么会出现另一个编辑器修改的文件？

当工作区根目录有 .git 时，普通可写主会话在执行前后采样 Git 状态，按路径、状态、大小和修改时间比较。在同一个时间窗口内产生的其他进程修改也会显示。每次运行只保留最近的状态差异，审批过的工具写入仍单独留存。

源码见 [`server/worktree.ts#L14–31`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/worktree.ts#L14-L31) · `export async function snapshot`

源码见 [`server/worktree.ts#L65–82`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/worktree.ts#L65-L82) · `export function compare`

Git 采样只保留元数据。超出 2000 条、超时或 Git 不可用时会跳过。子目录工作区、Git 忽略的文件、修改又还原的文件或保留相同时间与大小的修改可能无法检测。它不能替代完整文件备份。

[回到目录](#从这里开始)

<a id="history"></a>

## 10. 搜索、回退和压缩分别保留了什么？

SQLite 使用 WAL 日志模式。records 按类型和 ID 保存 JSON 对象，messages 按会话和递增序号保存消息。工作区在磁盘上，历史、模型列表和任务在数据目录的 pi.sqlite。

源码见 [`server/store.ts#L57–63`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/store.ts#L57-L63) · `this.db = new DatabaseSync`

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

源码见 [`server/engine.ts#L1223–1231`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1223-L1231) · `const history = safeHistory`

> **注意**　从某条消息建立分支会复制选定的消息范围。两个会话仍可能指向相同的工作区目录。即使在新分支里修改文件，旧分支随后调用 read 也会读到新的磁盘内容。

源码见 [`server/main.ts#L266–275`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L266-L275) · `case "fork":`

源码见 [`server/main.ts#L277–292`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L277-L292) · `case "truncate":`

源码见 [`server/engine.ts#L1318–1338`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1318-L1338) · `async compact(`

压缩把已有摘要和新增消息整理为最长 36000 字符的输入。生成期间若消息条数发生变化或会话又在运行，摘要不会写入。压缩存在信息损失，完整记录仍可用于回溯。

### DeepSeek 聊天导入

导入对话框读取 JSON，或从 ZIP 的 chat_sessions 路径选取 JSON。后端从 current_message_id 沿 parent_id 反向遍历，保留问答内容后恢复时间顺序。其他分支、历史工具执行与原始授权不会导入。

源码见 [`server/import.ts#L15–31`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/import.ts#L15-L31) · `export function conversation`

源码见 [`web/preview.ts#L71–83`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/preview.ts#L71-L83) · `async function readChatFiles`

### 用轨迹定位耗时和工具参数

![轨迹页按顺序显示用户、助手、工具 read 和助手四条记录](../assets/guide/trace.png)

**图 6**　① 输入 read 或 toolCallId 缩小范围。② 展开调用核对参数和返回值。示例模型只跑在本机，图中耗时和用量不能作为模型性能参考。

点击会话顶部的「轨迹」。先找到那条问题，再对照第一条助手记录、工具记录和下一条助手记录。工具失败时先检查路径和参数。如果工具已给出正确值，下一条助手记录却报错，应继续查第二次模型请求。

轨迹按用户消息划分轮次。服务端用单调计时器记录模型消息与工具执行起点，在消息结束时保存 durationMs。界面支持关键词检索、折叠和等宽切换。色条是各事件相对长度，不能当成整轮墙钟时间。

源码见 [`server/engine.ts#L1246–1255`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1246-L1255) · `const starts = new Map`

源码见 [`web/app.ts#L943–957`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L943-L957) · `function trajectory`

[回到目录](#从这里开始)

<a id="team"></a>

## 11. 主会话如何把任务交给另一个模型？

先决定谁来看结果。你想自己比对两个模型的答案，可以手动新建只读子会话。你希望主模型接着处理子会话发回的检查结果，可以让它用 subagent 委派。普通独立委派可以指定模型，没指定时先查子会话模型设置，再回落到父模型。

| 你需要的结果 | 选择 | 接下来谁推进 |
| --- | --- | --- |
| 让另一个模型独立读一份文件 | 新建只读子会话 | 你可以直接打开它查看记录 |
| 当前模型边做边等其他结果 | 模型调用 subagent | 子会话完成后回传报告 |
| 先提取内容，再按内容设计测试 | 运行工作流 | 每一步等上一步结束 |
| 把任务次序交给成员看 | 共享任务板 | 成员或你手动改变任务状态 |

源码见 [`server/engine.ts#L345–363`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L345-L363) · `  childSession(`

### 模型如何同时处理委派和主任务？

模型调用 subagent 启动一个独立的只读子会话。subagent_fork 会带入父会话中已经配对的历史消息并沿用父模型。子会话立即得到名称和 ID，模型发起的委派每个主会话最多同时运行六个。工作台顶部点「子会话与工作流」，可以查看、打开或停止正在运行的成员。

源码见 [`server/agents.ts#L49–66`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/agents.ts#L49-L66) · `  start(`

list_agents 返回主会话 lead 和直属成员。send_message 可以给运行中的成员补充要求，也可以让空闲成员再执行一轮。由模型启动的具名成员可向 lead 发送进展。这里限制为一层，不能向另一个主会话的成员发消息。

源码见 [`server/agents.ts#L84–103`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/agents.ts#L84-L103) · `async send(`

主会话用 wait_agent 等待报告，默认 30 秒，范围为 10 秒至 1 小时。用户插话或后台命令结束也能提前结束等待。messages 是本次取到的报告，more 表示还有未读报告。主会话已结束时，未领取的报告可以触发下一轮。报告队列保存在内存，子会话历史保存到数据库。

源码见 [`server/agents.ts#L171–187`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/agents.ts#L171-L187) · `async wait(`

源码见 [`test/app.test.ts#L388–401`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/app.test.ts#L388-L401) · `async fork returns`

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

源码见 [`server/agents.ts#L137–149`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/agents.ts#L137-L149) · `private post(`

源码见 [`server/engine.ts#L1315–1317`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1315-L1317) · `setImmediate(() => this.notifyOwner(id))`

手动新建子会话走 `POST /api/child`，页面会切换到子会话。模型工具通过 `ChildAgents` 登记委派和回传。两条路径共享会话存储，手动创建的会话不会因此自动向父模型发一段报告。

源码见 [`server/main.ts#L149–162`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L149-L162) · `case "child":`

### 顺序工作流

可以先让第一个子会话整理需求，再让第二个子会话给出测试项。每个步骤启动新子会话，后续步骤得到前面输出的末尾片段。最多六步，有一步未完成便停止。显式启动的工作流会保存各步结果。

源码见 [`server/engine.ts#L422–446`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L422-L446) · `async workflow(`

### 为什么第二项任务显示被依赖阻塞？

![共享任务板里，核对编号还在进行，更新报告一项被依赖阻塞](../assets/guide/team.png)

**图 7**　先完成「核对 note.txt 当前编号」，才能把「更新报告中的编号」改成进行中。新增成员和添加任务是两个独立操作。

打开「子会话与工作流」并开启团队协作。在共享任务板添加 A，设为进行中。再添加 B，在「前置任务」中选 A，状态保持待处理。保存后就能复现图中的阻塞。

服务把任务板存在主会话上。写入 B 时，`writeItem` 从 B 的前置项逐个往上找，遇到自己就拒绝循环依赖。只要 B 处于进行中或已完成，整条前置链都必须完成。反过来，想把 A 改回进行中，也要先把相关下游任务退回待处理。

任务板保存在根会话。任务可分配给根会话或它的子会话，每项任务可依赖一项前置任务。单独更改任务状态不会隐式启动模型。下面的结果来自依赖规则。

| 操作 | 判定 |
| --- | --- |
| 安排 B 依赖 A，A 未完成，启动 B | 拒绝，前置任务仍在进行 |
| 让 A 依赖已经依赖 A 的 B | 拒绝循环依赖 |
| 先完成 A，再启动 B | 允许 |
| B 仍在执行时将 A 重置为未完成 | 要求先重置下游任务 |

源码见 [`server/team.ts#L26–40`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/team.ts#L26-L40) · `let cursor = dependency`

会话目标可自动推进一至五轮。每轮结束都重新检查目标、暂停标记、取消状态、模式、父子关系和步数。暂停目标可阻止下一轮，正在执行的请求需要用停止按钮中断。

源码见 [`server/engine.ts#L1284–1299`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1284-L1299) · `for (let round = 1`

[回到目录](#从这里开始)

<a id="terminal"></a>

## 12. 终端、后台任务和会话有什么关系？

在「终端」输入 `echo PI_TERM_OK`，收起侧栏，再回到终端。之前的输出仍然可见，因为终端进程由服务端维护。交互终端使用伪终端（PTY），它会把浏览器按键交给 Shell，再把 Shell 的输出送回页面。

源码见 [`server/process.ts#L42–59`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/process.ts#L42-L59) · `export class Terminals`

源码见 [`web/app.ts#L1935–1952`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L1935-L1952) · `async function terminal(`

在同一浏览器新开一个标签页并连接这个终端。第二个页面可以接收输出，点「接管输入」后才能输入。服务只把当前 writer 所在连接的输入写给进程。接管会改变 writer，不会新开一个 Shell。

### 终端和后台任务的差别

| 行为 | 交互终端 | 后台命令 |
| --- | --- | --- |
| 通道 | WebSocket 传入按键、列数和行数 | HTTP 启动或模型工具调用 |
| 输出 | 每个终端保留最后 131072 个字符 | 默认保留最后 64000 个字符 |
| 断开 | 无标签页连接后最多再保留 15 分钟 | 可独立运行到结束、超时或手工停止 |
| 权限 | 设备和工作区相同才可连接 | 模型命令按会话权限审批 |

全局最多保留 16 个终端。多个页面可以同时看输出，同一时间只有一个页面能输入。结束终端、撤销对应 Cookie 或服务退出都不能保证再恢复这个进程。

源码见 [`server/process.ts#L112–118`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/process.ts#L112-L118) · `row.buffer =`

源码见 [`server/process.ts#L164–173`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/process.ts#L164-L173) · `if (msg.take)`

### 在任务面板同时看到运行中和失败

![后台任务列表，一条命令读出 PI-7284 并等待，另一条以退出码 7 失败](../assets/guide/jobs.png)

**图 8**　① 运行命令。② 停止仍在运行的命令。下面的退出码 7 是例子故意产生的，便于对照两种状态。

在原会话的右上角打开「工作区面板」，切到「任务」。点「运行命令」，先执行下方第一行。等它退出，再单独运行第二行。两行分两次提交，否则第一行的 exit 会结束整个进程。

**PowerShell · 每次只提交一行**

```powershell
echo CHECK_FAILED; exit 7
Get-Content note.txt; Start-Sleep 45
```

第二条会立刻读出编号，再等待 45 秒。如果你刚撤销了文件改动，应看到 `PI-7284`。在它运行时切换会话，再切回来，点击「停止」。状态会先变为正在停止，再在收到进程关闭回调后变为已取消。

顶部「后台 1/2」表示两条可见记录中还有一条在运行。列表空了，先确认当前会话。如果启动命令时还没有会话，点「查看未绑定任务」。这类任务按工作区查找，模型无法用 `job_list` 读取。

源码见 [`server/main.ts#L388–397`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L388-L397) · `case "job":`

### 三种入口各自用哪个时钟？

| 入口 | 何时返回 | 如何停止 |
| --- | --- | --- |
| 手动命令 | 立即获得 ID，默认 600 秒超时，设置可调 | 面板手动停止或等待超时 |
| 模型的前台命令 | 等待退出，支持后台任务的预设在等待超时后转入后台 | 转入后台前可取消该轮，精简模式超时终止 |
| 模型设置 run_in_background=true | 立即取得 job_id，前台等待上限不再限制运行时长 | 面板停止，或批准 job_kill |

源码见 [`server/jobs.ts#L311–328`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/jobs.ts#L311-L328) · `async execute(`

源码见 [`server/jobs.ts#L346–358`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/jobs.ts#L346-L358) · `if (options.allowPromotion)`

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

源码见 [`server/jobs.ts#L284–301`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/jobs.ts#L284-L301) · `child.on("close"`

### 为什么看过页面后，模型还能读到输出？

服务以工作区和会话共同确定任务归属。页面通过 jobs 接口读取当前输出快照。只有模型启动的后台命令对同会话的 job_list、job_output、job_kill 可见。job_list 查看状态，job_output 才移动模型的读取位置。正在前台运行的命令不会出现在列表中。

源码见 [`server/jobs.ts#L56–72`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/jobs.ts#L56-L72) · `private visible(`

Windows 使用 PowerShell，Linux 使用 Bash。标准输出和错误输出合并，默认只保留末尾 64000 个 UTF-16 代码单元。单次读取最多 18000 个代码单元，转义较多时缩短。gap 表示部分未读内容已被淘汰。more 为真时应继续读取同一个 ID。

源码见 [`server/jobs.ts#L154–173`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/jobs.ts#L154-L173) · `const gap =`

### 用八个字符算一遍读取位置

下面把缓冲区缩小到八个字符演示，真实默认值更大。`offset` 是已经从头部丢掉的长度，`cursor` 是模型下一次应该读取的绝对位置。页面只读快照，不碰 cursor。

| 动作 | 缓冲区与位置 | 模型能拿到什么 |
| --- | --- | --- |
| 输出 ABCD，模型第一次读取 | ABCD，offset=0，cursor 从 0 到 4 | ABCD |
| 再输出 EFG，用户在页面点刷新 | ABCDEFG，offset=0，cursor 仍为 4 | 页面看到全量，模型尚未读 EFG |
| 再输出 HIJKLMN | GHIJKLMN，offset=6，cursor 仍为 4 | E 和 F 在读取前已被淘汰 |
| 模型再次读取 | 起点取 max(0, 4−6)，cursor 更新到 14 | GHIJKLMN，gap=true |
| 无新输出又读一次 | cursor 仍为 14 | 空文本。是否结束要看 job.status |

页面默认只展示最近 16 行。点「展开」能显示服务仍然保留的内容，无法找回已被淘汰的字符。模型看到 `more=true` 时需要继续读取，直到取完整个可用片段。

源码见 [`web/app.ts#L2102–2110`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L2102-L2110) · `expand.hidden = lines.length`

**模型工具 · job_output 参数示例**

```text
{
  "job_id": "替换为当前会话的任务 ID",
  "wait": true,
  "timeout_ms": 30000
}
```

等待默认关闭。开启后最多等 600 秒，未指定时等 30 秒。超时或用户插话会结束本次等待，命令可以继续。模型任务自然结束后，已领取的结果不会再触发通知。未领取的结果在主会话空闲、未归档、上轮成功且允许工具时可触发新模型调用。手动任务和主动停止的命令不会触发这一流程。

源码见 [`server/engine.ts#L131–153`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L131-L153) · `  notifyOwner(`

> **注意**　后台命令与子会话通知共享连续三轮自动唤醒上限。自动唤醒会产生模型用量，写入和命令需确认。终端和手动命令拥有本机进程权限，仅应交给可信用户。

### 后台输出什么时候更新？

Jobs 合并同一工作区和会话 120 毫秒内的变化，通过 SSE 发出更新。顶部展示运行数和总数。浏览器只接受最后一次面板请求的结果，避免切换会话时旧响应覆盖当前输出。

源码见 [`server/jobs.ts#L38–47`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/jobs.ts#L38-L47) · `private changed(`

源码见 [`web/app.ts#L2050–2066`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L2050-L2066) · `async function renderJobs`

源码见 [`test/jobs-browser.ts#L48–59`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/jobs-browser.ts#L48-L59) · `await open(b.id)`

### 为什么切回旧会话不会显示别人的输出？

每次查询都带上工作区和会话 ID。服务按这两个字段筛选，前端收到结果后还会检查一次当前归属、请求版本和面板是否仍打开。例如 A 的请求先发后到，用户此时已在 B，旧响应就会被丢弃。

源码见 [`web/app.ts#L2055–2059`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L2055-L2059) · `if (owner !== jobsOwner())`

> **注意**　后台任务表只存在当前服务进程。刷新浏览器能恢复列表，重启服务不能恢复这些记录。请在停止服务前保留重要输出。达到保留上限后，服务也会清理较早的已结束记录。

[回到目录](#从这里开始)

<a id="automation"></a>

## 13. 自动化任务怎样避免重复启动？

后台任务运行一条操作系统命令。自动化任务保存一条提示词及其执行时间，到期后交给指定的 Pi 会话。可以选择单次、分钟间隔、五段 Cron 或包含时区的日历规则。主服务每两秒扫描一次任务。

源码见 [`server/schedule.ts#L85–104`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/schedule.ts#L85-L104) · `export function nextTime`

源码见 [`server/main.ts#L657–661`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L657-L661) · `engine.tick()`

### 每月最后一个工作日，核对一次编号

![新建自动化任务，选择首次新建之后复用，使用上海时区的 RRULE](../assets/guide/schedule.png)

**图 9**　① 决定下次运行能否看到这次的上下文。② 整段粘贴两行日历规则。保存后，页面会列出下次执行时间。

点左侧「自动化任务」里的「新建」。名称填「每月核对编号」，提示词填「读取 note.txt，报告当前编号」。选同一个工作区和能调用文件工具的模型。将「投递到」设为「首次新建，之后复用」，运行方式选「日历规则 · RRULE」。

下面两行必须一起输入。`DTSTART` 指定起点、时区和本地时刻。`FREQ=MONTHLY` 让每个月各自计算候选日期。`BYDAY` 只选周一到周五，`BYSETPOS=-1` 再从中选最后一个。

**RRULE · 每月最后一个周一至周五，上海时间早上八点**

```text
DTSTART;TZID=Asia/Shanghai:20250901T080000
RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1
```

这里按星期过滤，法定假日和调休需要另行安排。DTSTART 使用 TZID 地区名或结尾带 Z 的 UTC 时间。规则不接受秒级频率，COUNT 上限为 1000，不能与 UNTIL 同时出现。服务器先检查字段，再用 rrule-temporal 计算下一次未来时刻。Cron 单独使用 cron-parser 和对应的时区。

例如，2025 年 9 月的最后一天是周二。测试把当前时刻固定在 9 月 2 日，算出下次是 9 月 30 日上海时间 08:00，换成 UTC 是 00:00。你今天粘贴同一条规则，服务会从今天往后找下一个匹配时刻。

源码见 [`server/schedule.ts#L6–21`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/schedule.ts#L6-L21) · `export function repeat`

源码见 [`test/app.test.ts#L635–647`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/app.test.ts#L635-L647) · `RRULE respects timezone`

### 任务投递到哪个会话？

| 页面选择 | 模型 target | 上下文 |
| --- | --- | --- |
| 已有会话 | this_session | 模型投给自身，页面可选同一工作区的主会话，沿用它的模型和历史 |
| 首次新建，之后复用 | new_once | 第一次创建独立会话，后续使用保存的目标 ID |
| 每次新建会话 | new | 每次独立执行，历史互不混合 |

源码见 [`server/engine.ts#L242–261`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L242-L261) · `if (t.target === "this_session")`

源码见 [`web/app.ts#L1641–1659`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L1641-L1659) · `function taskDialog(`

任务执行前设置 running，避免同一个任务并发。若目标正忙，到期任务保留到目标空闲再执行一次，手动运行会提示正在执行。下一次从实际触发时间往后计算，不逐次补跑漏掉的周期。最后一次执行后任务进入已结束。删除被绑定的会话前，需移除或改投关联任务。

源码见 [`server/engine.ts#L267–287`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L267-L287) · `async runTask`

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

源码见 [`server/engine.ts#L321–325`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L321-L325) · `  tick() {`

源码见 [`server/schedule.ts#L108–111`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/schedule.ts#L108-L111) · `return now + task.interval`

### 用两次立即运行验证复用

![同一自动化任务有两条已完成的执行记录，每条都有打开按钮](../assets/guide/receipts.png)

**图 10**　两条记录可以指向同一段会话。这里两次都在同一分钟手动触发，点「打开」可以对照对话。

保存后点播放按钮。等「查看记录」显示 1，再运行一次，等数字变成 2。逐条打开记录。如果选择「首次新建，之后复用」，第二次运行的会话里应能看到第一次的问答。选择「每次新建」时应打开两段不同的会话。

> **实测**　Edge 演示在隔离服务里创建图中的任务并运行两次。脚本核对两条记录的打开按钮，确认它们带有相同的会话 ID。这次验证使用立即运行，没有等待日历日期到来。

源码见 [`test/guide-screens.ts#L281–287`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/guide-screens.ts#L281-L287) · `assert.equal(await records.count()`

对于完全访问的已有会话，自动运行时按修改前询问处理，原权限设置不变。只读和计划限制继续生效。查看记录可回到对应会话，同一目标的重复执行仍分开显示。保留最近 50 条执行记录。重启时重置残留运行标记并记下中断。

源码见 [`server/engine.ts#L1139–1144`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1139-L1144) · `if ((scheduled || jobWake)`

源码见 [`server/engine.ts#L304–317`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L304-L317) · `task.receipts =`

源码见 [`test/app.test.ts#L703–721`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/app.test.ts#L703-L721) · `automatic due delivery`

> **提示**　用未来的触发时间保存任务并点两次立即运行，每次等上一轮完成。对比查看记录中的会话 ID，可以检查是否复用。调度器在单个服务内运行，同一数据目录只启动一个实例。

试完记得暂停或删除练习任务。暂停只阻止下一次自动触发，历史会话仍保留。若创建目标或运行前检查失败，服务可能只保存 `task.error`。这时要先看任务行上的错误，不能只看执行记录条数。

源码见 [`server/engine.ts#L314–320`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L314-L320) · `task.error = e.message`

[回到目录](#从这里开始)

<a id="extensions"></a>

## 14. 哪些扩展会运行本机程序？

文本插件和 MCP 服务的执行方式不同。插件页的发现目录来自仓库内的清单，安装后保存到本地数据库。固定到侧栏的选择保存在当前浏览器。

| 类别 | 触发方式 | 行为 |
| --- | --- | --- |
| 全局指令 | 启用后发送新请求 | 加入系统提示 |
| 技能 | 输入 / 或由模型读取 | 传入技能文本，可加载工作区 .agents/skills 下的 SKILL.md |
| 角色 | 通过模式菜单或固定入口选择 | 修改会话角色提示 |
| MCP | 探测或允许该工具的会话启动 | 启动指定进程并读取可用工具 |

源码见 [`shared/catalog.ts#L12–26`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/shared/catalog.ts#L12-L26) · `const catalog`

源码见 [`server/engine.ts#L543–552`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L543-L552) · `Read a workspace skill`

### MCP 握手与执行

MCP 是工作台和外部工具进程之间交换请求的协议。此处使用 stdio，也就是把一行 JSON 写到子进程的标准输入，再从它的标准输出接收结果。先确认命令、参数和执行目录。点击探测就可能启动程序。

1. [连接](#extensions)　按插件与目录找进程
2. [发现](#extensions)　握手并取工具清单
3. [调用](#profiles)　确认参数并发送请求
4. [返回](#engine)　把结果交给 Pi

服务端通过标准输入输出传递 JSON-RPC。先 initialize，再发送初始化完成通知并请求 tools/list。根据工具规格生成 Pi 工具。调用模型请求的 MCP 工具时发送 tools/call。配置中不要直接写入可共享的密钥。

源码见 [`server/process.ts#L274–286`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/process.ts#L274-L286) · `await call("initialize"`

源码见 [`server/engine.ts#L1093–1111`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1093-L1111) · `const name = "mcp__`

### 探测成功，为什么模型仍然用不了？

| 检查点 | 看到什么 | 下一步 |
| --- | --- | --- |
| 加载 | 程序已启动，但没有工具 | 看初始化和列表请求是否超时，确认标准输出只承载协议消息 |
| 暴露给模型 | 插件已启用，但轨迹里没有调用 | 核对会话预设和权限。名字形如 mcp__插件名__工具名 |
| 执行 | 出现等待确认 | 检查参数后再确认，模型请求不会替你同意 |
| 响应 | MCP 已取消或超时 | 先核实外部动作是否已完成，再决定是否重试 |

连接以插件 ID 和当前工作目录组合为键。首次连接会派生子进程，后续连接可复用。每个请求分配递增 ID，回包按 ID 找到等待它的函数。初始化和列表请求各有 10 秒期限，工具执行为 90 秒。超时会发送取消通知并移除等待项，外部程序已经产生的副作用需要另外核实。

源码见 [`server/process.ts#L216–227`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/process.ts#L216-L227) · `const key = spec.id + "@"`

源码见 [`server/process.ts#L240–252`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/process.ts#L240-L252) · `method === "tools/call"`

源码见 [`server/engine.ts#L1106–1115`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1106-L1115) · `const result = await conn.call`

### 网页搜索与查看

设置中支持 SearXNG 请求地址、结果数量、搜索次数和独立开关。查询前显示主机及关键词。网页正文工具要求确认 URL，禁止自动跳转且限制读取量。浏览器面板为单独的 HTTPS 沙盒 iframe，目标站点可拒绝嵌入。

源码见 [`server/engine.ts#L924–943`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L924-L943) · `const endpoint = settings.searchUrl`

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
| npm run verify-jobs | Edge、本机测试服务与系统命令 | 会话隔离、停止、退出码、刷新及停止子会话 |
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
# 已在本机配置 Codex 时
npm run verify-codex
npm run verify-codex-job
```

> **实测**　Windows 上的 30 项测试通过。Edge 在隔离工作区验证了后台任务的会话隔离、停止、退出码 7、刷新和停止子会话。浏览器配图脚本还核对了写入前后的磁盘内容和撤销结果。这些检查使用本地预设响应，没有访问真实模型账号。

### 模型调用了 read，为什么回答为空？

曾有一次 Qwen2.5 请求得到空的工具文本。该次未记录参数，不能归因到某一个模型参数。检查代码时发现显式 limit=0 会让原有切片始终为空，已单独修复和回归。现在零值使用默认行数，起点超出文件行数时会提示重试。真模型检查打印 read 参数，仍要求返回文件内真实编号。

源码见 [`server/engine.ts#L473–492`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L473-L492) · `Read a UTF-8 workspace`

源码见 [`test/app.test.ts#L148–159`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/app.test.ts#L148-L159) · `a model supplying explicit zero`

### 浏览器和进程级回归

浏览器脚本使用新的临时工作区，安装目录插件、创建自动化、预览 DOCX、验证交互终端回显与重新接管，再核验文件回复、右键菜单、轨迹、反馈和团队板。390 像素宽度的断言检查横向溢出，没有覆盖所有移动设备。

源码见 [`test/browser.ts#L153–160`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/browser.ts#L153-L160) · `const second = await`

源码见 [`test/browser.ts#L234–244`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/browser.ts#L234-L244) · `width: 390`

进程重启测试在相同数据目录重新启动 Node 服务。MCP 使用本机受控 stdio 测试程序。自动化中的 HTTP 模型夹具可以稳定覆盖拒绝、允许、冲突和取消，真实模型通过独立命令验证。

源码见 [`test/app.test.ts#L533–544`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/app.test.ts#L533-L544) · `restart keeps session history`

源码见 [`test/app.test.ts#L550–560`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/app.test.ts#L550-L560) · `MCP stdio discovery`

### 审批和撤销能否真正改变磁盘？

真实模型验收脚本使用 Edge 和本机 Qwen3，目标文件为临时工作区的 result.txt。脚本在批准前检查文件尚不存在，批准后对照磁盘里的随机内容，最后从变更面板撤销并检查文件消失。

写入测试选用精简模式和修改前询问。仅在审批类型、文件路径和随机内容符合本次预期时点击对应审批按钮。模型换行、解释性内容或改用其他工具都会导致验证失败。

源码见 [`test/real-write.ts#L44–61`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/real-write.ts#L44-L61) · `assert.equal(req.kind`

### 怎样证明模型确实使用了后台命令？

verify-codex-job 在临时工作区生成随机值。脚本只批准一次与预期完全相同的文件读取命令，检查后台状态、job_id、job_output 返回文本、退出码、最终模型与回答。模型可以拒绝或偏离提示，任一断言失败都会使脚本退出。

源码见 [`test/real-job.ts#L36–45`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/real-job.ts#L36-L45) · `const allow =`

源码见 [`test/real-job.ts#L54–67`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/real-job.ts#L54-L67) · `const jobId =`

[回到目录](#从这里开始)

<a id="deploy"></a>

## 16. Docker 模板会保存哪些数据？

容器模板采用两阶段构建。构建阶段锁定依赖并编译前端，运行阶段在 Node 24 镜像中使用非 root 用户和 tini。Compose 只在宿主机回环地址发布服务端口，工作区和数据目录各有一个命名卷。

源码见 [`Dockerfile#L1–20`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/Dockerfile#L1-L20) · `FROM node:`

源码见 [`compose.yaml#L6–24`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/compose.yaml#L6-L24) · `ports:`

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

源码见 [`ci/verify.yml#L22–34`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/ci/verify.yml#L22-L34) · `docker compose up`

[回到目录](#从这里开始)

<a id="docs"></a>

## 17. 打开文档为什么会看到空白页？

先确认打开位置。仓库的 HTML 文件预览、工作台提供的导读页面和解压后的离线文件有不同的运行环境。选择下面与当前入口对应的方式。

| 打开位置 | 正确入口 | 检查方法 |
| --- | --- | --- |
| GitHub | 仓库的 docs/README.md | 应直接显示目录、章节、表格、代码和源码链接。 |
| 本机工作台 | 登录后点更多 → 使用文档 | 打开 /docs/，切换章节后地址以 #c- 和章节 ID 结尾。 |
| 不执行脚本的预览器 | 打开 docs/README.md | 正文无需 JavaScript，仍能看到源码定位。 |
| 离线导读 | 先将 guide.zip 解压，再打开 index.html | 点击前言和目录，搜索 createAgent。 |
| 登录已过期 | 重新登录，再打开 /docs/ | 仅服务首页的健康检查成功不能证明已登录。 |

### 怎样读图和查源码

在工作台或离线 HTML 里点截图，可在对话框里放大。再次点图切换原始像素大小，按 Esc 关闭。关系图的节点可以跳章。权限、等待和调度示例用下拉菜单切换条件，所有选择都只在本地改变说明文字。

搜索 `job_output` 可以找到增量读取和验证步骤。搜索 `applyChange` 可以找到旧值比较和撤销。点源码定位会打开固定提交的 GitHub 行号。离线时可先看文件路径和检索短词，私有仓库链接需要登录并拥有访问权限。

### 如何避免后续只更新其中一种格式

`guide.json` 保存章节、演示条件、图片说明和定位信息。repo-guide 负责导读、搜索、章节跳转、关系图和离线索引。项目脚本再把 PNG 嵌入单页，更新 ZIP，并给 GitHub 输出含相对图片链接、Mermaid 图和静态对照表的 Markdown。

源码见 [`scripts/guide-build.ts#L5–13`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/scripts/guide-build.ts#L5-L13) · `const script =`

源码见 [`scripts/guide-figures.ts#L92–110`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/scripts/guide-figures.ts#L92-L110) · `const bytes = readFileSync(path)`

只改文字时，用现有截图即可。若界面操作有变化，先运行 `npm run docs:screens`，检查 `assets/guide` 中的目标控件、标号和演示数据，再构建。图片插入位置取自章节的 figures 数组。修改小节标题时也要同步修改其中的 heading。

源码见 [`scripts/guide-markdown.ts#L57–75`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/scripts/guide-markdown.ts#L57-L75) · `function block(`

源码见 [`server/docs.ts#L13–29`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/docs.ts#L13-L29) · `export function serveDocs`

**PowerShell · 使用已安装的 repo-guide**

```powershell
npm run docs:build
npm run docs:check
npm run verify-docs
npm test
```

浏览器测试从工作台菜单进入页面，逐章确认标题和可见正文，再对磁盘上的 HTML 做同样检查。服务测试检查未登录提示、只读文字入口、未知路径响应和 ZIP 内网页一致性。

源码见 [`test/docs.ts#L39–61`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/docs.ts#L39-L61) · `for (const doc of [online, offline])`

源码见 [`test/integration.test.ts#L39–55`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/integration.test.ts#L39-L55) · `docs require login`

构建脚本默认在 `~/.codex/skills/repo-guide/scripts/build.py` 查找生成器。其他安装位置可用 `REPO_GUIDE_BUILDER` 指向 build.py。`PYTHON` 可指定解释器。阅读生成好的网页不需要安装 Python 或技能。

源码见 [`test/docs.ts#L59–75`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/test/docs.ts#L59-L75) · `const images = doc.locator`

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

源码见 [`server/main.ts#L119–131`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/main.ts#L119-L131) · `async function api(`

源码见 [`server/engine.ts#L1137–1152`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L1137-L1152) · `async run(id:`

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

在 `Engine.tools` 构造本轮工具表时注册参数，复用 `store.read` 做路径与大小检查，继续遵循预设筛选。若通用消息已经能表示结果，不需要另加一组 HTTP 路由。确实需要专用展示时，再在网页的消息渲染函数里按工具名处理。

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 注册工具 | 构造调用参数 | 工具名称、参数形状和必填字段决定模型能发出什么请求。 | [`server/engine.ts#L48–65`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L48-L65) · `function tool(` |
| 执行结果 | 文本消息 | 通用适配器把普通返回值序列化，过长时截断。 | [`server/engine.ts#L67–79`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/server/engine.ts#L67-L79) · `const data = await fn` |
| 消息列表 | 可展开结果 | 页面从工具消息读取名字、错误标记和正文。 | [`web/app.ts#L839–848`](https://github.com/baozibz/pi-dsh-web/blob/bf23c7b46d2b6bedee66fa65b7824eff600f4eb4/web/app.ts#L839-L848) · `if (m.role === "toolResult")` |

测试时让同一个夹具分别调用合法文件、缺失文件和被禁止的路径。检查服务返回的内容、历史里对应的工具消息以及浏览器里展开后的文字。这样可以分辨错误来自注册、执行还是渲染。

### 上游行为与本项目的对应关系

上游 Web 装配中的 145 个配置 ID 包含 121 个插入行，也有配置覆盖和禁用项。仓库中的 FEATURES.md 为每一项提供上游行号、适配说明和本地代码入口。配置表无法替代端到端验收，不能把行数换算成功能覆盖率。

这里以独立 HTTP 服务替代 Cordis 宿主，以 Pi 原生工具替代 DSH 工具注册，以 DOM 和 TypeScript 管理页面。上游通用 PTC 运行时、动态 Cordis 扩展、官方登录、云端同步、远程设备桥接、系统级沙箱和原生 Office 组件仍存在差异。

| DSH 的功能 | Pi 中的实现位置 | 实际使用时的差别 |
| --- | --- | --- |
| 工具装配与预设 | Engine.tools 按会话生成工具表，createAgent 把它传给 Pi | 加一个工具要同时检查预设筛选和只读分支。启用标准模式不会自动启用所有插件。 |
| 会话内后台工作 | Jobs 按工作区和会话管理进程，notifyOwner 投递完成信息 | 上游分开控制运行中和结束后的保留字节数。Pi 按字符位置保留末尾一段，主会话空闲时处理通知。 |
| 自动化日历与投递 | nextTime 算下一次，runTask 绑定目标，SQLite 保留记录 | 已有会话、首次新建后复用、每次新建均可选。Pi 还提供分钟间隔与 Cron，所有日历组合尚未逐一比对。 |
| 子代理控制 | ChildAgents 维护名称、报告与等待者 | 子会话只读且限直属一层。名称相同的其他主会话成员不能互相发消息。 |
| 团队共享任务 | writeItem 在主会话内检查负责人和前置链 | 一项任务只能指定一项直接依赖。上游的多项依赖、并发版本检查和写入范围没有完整移植。 |
| Office 处理 | web/preview.ts 在浏览器提取文字和单元格 | 可在页面核对文字，不能要求模型用上游文档工具做格式转换、重算或高保真渲染。 |

例如要把后台任务从内存改为可恢复记录，先分别定义三个结果。重启后能查看历史输出、能识别上次任务被中断、能继续控制原来的进程，这三件事需要不同的验收步骤。当前实现只保证在同一服务进程内刷新后能重新查看。

[官方 Web 配置](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml) · [上游五套预设](https://github.com/deepseek-ai/deepseek-harness/tree/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets) · [本仓库逐项对照](https://github.com/baozibz/pi-dsh-web/blob/main/FEATURES.md) · [核心行为核查与缺口](https://github.com/baozibz/pi-dsh-web/blob/main/CORE-AUDIT.md) · [回到验证](#checks)

### 维护这份导读

源码引用绑定到指定提交。更新时先检查新的调用点和测试，再修改 guide.json 里的 revision、blob 和引用范围。运行 `npm run docs:build` 后按文档维护章核验。离线网页保留定位和短词，没有嵌入完整私有源码。

[维护图解手册](#docs) · [重新做一遍读取实验](#start)

[回到目录](#从这里开始)
