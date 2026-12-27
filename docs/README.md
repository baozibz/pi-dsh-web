# Pi DSH Web 图解手册

在工作区写下一个随机编号。跟随它经过浏览器、Pi、文件工具和 SQLite，再看一次审批、一次冲突或一次重启怎样改变结果。

[项目首页](../README.md) · [核心差异](../CORE-AUDIT.md) · [功能对照](../FEATURES.md) · [离线版 ZIP](guide.zip) · [导读源文件](../guide.json)

## 从这里开始

本页包含全部章节，可在 GitHub 直接阅读。运行工作台后也可点击「更多 → 使用文档」。离线版需要先解压 guide.zip，用浏览器打开其中的 index.html。使用不执行脚本的预览器时，请直接读本页。

0.1.0 · 8fae72f　希望本机运行工作台的用户、排查工具调用的维护者，以及准备独立实现类似 Web 端的 TypeScript 开发者。

按 8fae72f 的源码追踪 Pi 实现。基准是 DeepSeek Harness e018ed8 的 Web 装配和预设。Windows 上验证了 Node、Edge、Ollama、Codex 及部分本机进程。容器、官方云服务、原生沙箱和完整第三方插件兼容性未验证。

| 章节 | 主题 | 页面 |
| --- | --- | --- |
| 1 | 快速上手 | [模型怎样知道文件里的随机编号？](#start) |
| 2 | 快速上手 | [哪些组件随应用一起运行？](#map) |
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

## 1. 模型怎样知道文件里的随机编号？

给模型的问题中只写文件名，保留一个仅自己知道的随机编号。若轨迹有 read 的返回值，最终回答也包含它，就能分别核对工具和模型两段工作。

### 在本机运行

**PowerShell · 首次启动**

```powershell
gh repo clone baozibz/pi-dsh-web
cd pi-dsh-web
npm ci
ollama list
$env:PI_MODELS = "qwen3:8b"
npm start
```

准备 Node.js 24.9 以上和已启动的 Ollama。列表中需要有配置的模型。首次打开终端给出的完整链接。右上角打开文件面板，新建 note.txt，保存任意随机编号。确认选择标准模式后发送下方问题。

### 从输入到核验

**输入示例**

```text
使用 read 工具读取 note.txt。文件里有一个随机编号，收到工具返回值后直接原样输出这个编号。
```

1. [发送](#browser)　组装提示及附件
2. [执行](#engine)　Pi 调用工具
3. [保存](#files)　核验文件和记录
4. [复查](#checks)　刷新与回归测试

> **实测**　Windows 的 Edge 测试中，Qwen3 8B 从测试临时目录读出 PI-9266c3a5。页面重载后保留了这个编号。每次测试都会重新生成值。

源码见 [`test/harness.ts#L22–25`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/harness.ts#L22-L25) · `PI-" + randomUUID`

源码见 [`test/real.ts#L36–48`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/real.ts#L36-L48) · `assert.equal(h.session.status`

> **提示**　如果模型只复述了问题，先看轨迹是否出现 read。仅在聊天窗口看到一段文字，无法证明工作区访问成功。

[回到目录](#从这里开始)

<a id="map"></a>

## 2. 哪些组件随应用一起运行？

这个仓库可以在没有 DSH 安装目录的机器上独立启动。上游克隆目录用来对照行为。npm 只安装本项目声明的依赖，前端由 esbuild 打包，服务端直接执行可擦除类型的 TypeScript。

源码见 [`package.json#L13–21`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/package.json#L13-L21) · `"build":`

源码见 [`tsconfig.json#L13–18`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/tsconfig.json#L13-L18) · `erasableSyntaxOnly`

| 组成 | 入口 | 责任 |
| --- | --- | --- |
| 浏览器 | web/index.html 与 web/app.ts | 渲染、输入、审批、事件订阅和文件面板 |
| 服务 | server/main.ts | 登录、路由、状态快照、事件扇出和计时器 |
| 智能体 | server/engine.ts 与 models.ts | 工具权限、模型调用、子会话和任务调度 |
| 持久层 | server/store.ts | SQLite 对象、消息序列、文件路径和差异 |
| 进程 | server/process.ts | PTY、命令、Git 和 MCP |
| 共享定义 | shared/types.ts 与 catalog.ts | 消息周边数据、预设和内置插件目录 |

下图的箭头表示调用或传输方向。终端输入使用单独的双向连接，避免混入模型消息。

```mermaid
flowchart LR
  N0["页面"]
  N1["请求"]
  N2["终端"]
  N3["工具"]
  N4["Shell"]
  N0 --> N1
  N0 --> N2
  N1 --> N3
  N2 --> N4
```

[页面](#browser) · [请求](#access) · [终端](#terminal) · [工具](#engine) · [Shell](#terminal)

源码见 [`server/main.ts#L581–592`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L581-L592) · `const server = createServer`

> **注意**　tsconfig 开启 strict 和 noImplicitAny，单独关闭了 strictNullChecks 与 useUnknownInCatchVariables。对象在 API 边界仍需要运行时校验。

[回到目录](#从这里开始)

<a id="access"></a>

## 3. 谁能进入工作区，如何撤销访问？

客户端读入 URL 片段中的令牌并提交登录。服务返回 HttpOnly、SameSite=Strict 的随机 Cookie。API 也接受使用启动令牌的 Bearer 请求，便于本机脚本测试。

源码见 [`server/main.ts#L60–68`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L60-L68) · `function verify(`

源码见 [`server/devices.ts#L27–38`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/devices.ts#L27-L38) · `login(req:`

在左下角的更多菜单打开已连接设备。撤销某条记录会使它的 Cookie 失效，并通知已登记的连接释放资源。服务重启会清空内存中的设备表。只要某人仍持有有效的启动令牌，仍然可以重新登录。

源码见 [`server/devices.ts#L55–61`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/devices.ts#L55-L61) · `revoke(id: string)`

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

本机运行 Node 服务的用户需要能读取自己的 Codex 登录状态。将下方配置加入项目的 .env，然后重新启动。模型 ID 需要同时在本机账号可用列表和当前 Pi 版本中出现。示例来自本次验证环境。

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

源码见 [`test/real.ts#L7–20`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/real.ts#L7-L20) · `const useCodex`

### 从模型配置到调用

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 启动配置 | 本地目录 | 启用时使用 Pi 的模型描述创建数据库记录。只写入元数据。 | [`server/codex.ts#L21–40`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/codex.ts#L21-L40) · `export function configureCodex` |
| Agent | 固定提供方 | 按来源分支，使用 Pi 的 Codex 流式协议和顺序工具执行。 | [`server/models.ts#L87–105`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/models.ts#L87-L105) · `config.source === "codex"` |
| 提供方 | 本地登录 | 每次请求需要凭据时读取本机登录，不在浏览器储存副本。 | [`server/codex.ts#L48–63`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/codex.ts#L48-L63) · `function codexLogin` |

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

> **实测**　本机 gpt-6.3-astra 通过工作台的连接探测返回 Pi OK，独立测试调用 read 并返回当次生成的 PI-47e1196b。未使用用户已有会话作为测试输入。

[回到目录](#从这里开始)

<a id="browser"></a>

## 5. 发送之后，浏览器为什么还要订阅事件？

点击发送时，浏览器把普通文本和引用内容按顺序拼接。图片单独放入 images。初次发送会先创建会话，随后附带会话 ID 和 requestId 提交提示。空白消息在运行期间用于停止。

源码见 [`web/app.ts#L2397–2410`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L2397-L2410) · `async function send(`

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 输入框 | 会话接口 | 首条消息发出前取得新的会话 ID。 | [`web/app.ts#L2430–2437`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L2430-L2437) · `const session = await api("new"` |
| 提示接口 | Engine.run | 空闲会话异步启动。接口返回 accepted，后续状态通过事件发送。 | [`server/main.ts#L317–323`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L317-L323) · `if (engine.active.has(id))` |
| Pi 回调 | 事件流 | 把思考和正文增量区分为两个键。 | [`server/engine.ts#L1252–1260`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1252-L1260) · `e.type === "message_update"` |
| 事件流 | 消息列表 | 只处理当前会话的消息，结束后重新请求历史。 | [`web/app.ts#L1240–1256`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L1240-L1256) · `if (ev === "message")` |

### 中途插入和追加消息

执行中按普通发送会调用 followUp。Ctrl 加 Enter 使用 steer，在 Pi 可插入的时机提供引导。正在启动、工作流运行中或追加图片时会拒绝不兼容的请求。相同 requestId 可阻止当前会话最后一次主请求的重复提交，不构成全局幂等队列。

源码见 [`server/engine.ts#L1143–1158`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1143-L1158) · `const running = this.active.get(id)`

### 断线后如何补齐

浏览器重连时拉取全局快照，再请求当前会话历史。数据库只记录已结束的消息，进行中的文本和思考来自活跃对象。连接中断前已经显示的片段可能尚未落盘。

源码见 [`web/app.ts#L1259–1264`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L1259-L1264) · `source.onopen =`

### 怎样修改工作台快捷键？

在左下角进入快捷键页，点修改并按组合键。系统会拒绝与现有操作冲突的键位。可以清除单个绑定，也可以恢复默认。终端激活、中文输入法正在组合或模态框打开时，普通快捷键不会抢走输入。

源码见 [`web/keyboard.ts#L50–66`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/keyboard.ts#L50-L66) · `function saveBinding`

宽屏下可拖动侧栏分隔线，聚焦分隔线后按左右方向键逐步调整。双击分隔线恢复默认宽度。尺寸、快捷键和固定入口仅保存在当前浏览器，切换设备不会自动同步。

源码见 [`web/keyboard.ts#L67–82`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/keyboard.ts#L67-L82) · `function setupResize`

[回到目录](#从这里开始)

<a id="http"></a>

## 6. 如何用接口复现一次会话？

工作台使用同源 HTTP JSON。除事件流和静态资源外，业务操作通过 POST 完成。下面的脚本适用于已配置固定 PI_TOKEN 且终端持有同一环境变量的本机服务。不要将真实令牌写入脚本。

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

源码见 [`server/main.ts#L125–138`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L125-L138) · `case "history":`

源码见 [`server/main.ts#L325–331`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L325-L331) · `case "answer":`

### 失败时保留哪些证据

HTTP 401 先检查登录。HTTP 400 查看 JSON 中的 error 字段。已受理的请求若执行失败，检查 session.status 和 session.error。若尚有待审批项，在界面核对后处理。超过脚本的轮询时限只会停止本地等待，服务端请求可能仍在执行。

源码见 [`server/main.ts#L599–612`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L599-L612) · `path === "/api/events"`

[回到目录](#从这里开始)

<a id="engine"></a>

## 7. Pi 怎样把模型的 read 请求变成文本？

模型只产生工具名和参数。Pi 按传入的工具定义执行，得到结果后继续请求模型。本例中的最终编号必须与临时文件的实际内容相符。

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| Engine.run | Engine.tools | 根据会话、模型和权限建立本轮工具表。 | [`server/engine.ts#L1230–1236`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1230-L1236) · `const tools = await this.tools` |
| createAgent | Pi Agent | 设置顺序工具执行，streamSimple 负责请求 OpenAI 兼容接口。 | [`server/models.ts#L89–98`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/models.ts#L89-L98) · `return new Agent(` |
| 模型请求 | 工作区读取 | read 接受相对路径，按行号和行数截取文本。 | [`server/engine.ts#L473–484`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L473-L484) · `Read a UTF-8 workspace` |
| message_end | SQLite | 保存已结束消息，另发消息事件给客户端。 | [`server/engine.ts#L1276–1280`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1276-L1280) · `this.db.append(id, record)` |

### 接入本地或远程端点

首次创建模型目录时按 PI_MODELS 分割 ID，默认端点来自 PI_BASE_URL。设置 DEEPSEEK_API_KEY 时也读取 Pi 的 DeepSeek 目录。已有模型时不会重新灌入默认值。设置页面支持显式新增、修改和测试连接。

源码见 [`server/models.ts#L14–32`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/models.ts#L14-L32) · `function seedModels`

服务端按模型配置来源选取密钥。修改端点时旧密钥只在地址保持一致时沿用。状态快照去掉模型 key 字段。手工输入的密钥以明文存在 SQLite 中，数据库备份也要保护。

源码见 [`server/models.ts#L73–77`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/models.ts#L73-L77) · `old?.endpoint`

源码见 [`server/main.ts#L107–110`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L107-L110) · `.map(({ key, ...m })`

### 为什么工具会中途停下

finishTurn 计步。默认上限为 24 步，到达上限且仍有工具结果时记录错误。用户停止会调用 abort。若服务被强制终止，下次启动把原来仍在运行的会话标成 interrupted。

源码见 [`server/engine.ts#L1237–1245`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1237-L1245) · `finishTurn:`

源码见 [`server/engine.ts#L121–128`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L121-L128) · `status: "interrupted"`

[回到目录](#从这里开始)

<a id="profiles"></a>

## 8. 切换模式究竟改变了什么？

预设决定可用工具集合，角色提供额外系统文本，计划模式和权限进一步限制工具。左下角设置中的默认预设用于后续新会话，当前会话在输入区选择。

源码见 [`shared/catalog.ts#L1–9`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/shared/catalog.ts#L1-L9) · `export const profiles`

| 模式 | 提供的能力 | 与上游的差异 |
| --- | --- | --- |
| 标准 | 工作区、命令、子代理、任务与本地扩展 | 使用 Pi 工具协议 |
| 对话 | 可用的网页工具和显式附件 | 不隐式读取 AGENTS.md |
| 精简 | 文件读写、视觉读取与平台命令 | 模型命令为独立进程 |
| 批量工具 | 额外的 batch_read | 按序完成不超过十个只读操作，不运行 PTC 程序 |
| 扩展开发 | 额外的 create_extension | 只能创建经审批的停用文本扩展 |

源码见 [`server/engine.ts#L956–965`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L956-L965) · `s.profile === "chat"`

源码见 [`server/engine.ts#L1046–1059`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1046-L1059) · `"batch_read"`

### 从只读计划进入执行

用 /plan on 进入计划模式。回答结束后预览、保存计划或确认开始执行。确认时恢复标准执行状态并继续当前上下文。之前使用完全权限的会话会降为修改前询问。子会话始终屏蔽写文件与命令。

源码见 [`web/app.ts#L2816–2832`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L2816-L2832) · `act === "executePlan"`

源码见 [`server/engine.ts#L451–460`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L451-L460) · `const readOnly =`

> **注意**　权限规则作用于模型的工具列表。手工编辑文件、启动程序或在终端输入仍然具有本机服务账户的权限。

[回到目录](#从这里开始)

<a id="files"></a>

## 9. 文件何时真正被改动？

在工作区创建一个只有一行的 note.txt，选择修改前询问，让模型把这一行改成新的编号。审批卡片里的差异来自提议写入的内容。拒绝后原文件应维持不变。

| 起点 | 终点 | 条件与变化 | 源码 |
| --- | --- | --- | --- |
| 工具参数 | secure | 按工作区逐段检查绝对路径、父目录、敏感名称和链接。 | [`server/store.ts#L126–147`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/store.ts#L126-L147) · `export function secure` |
| 旧版本 | 差异 | 读取写入前的完整文本，用统一差异格式显示改动。 | [`server/store.ts#L227–242`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/store.ts#L227-L242) · `export function change` |
| 待确认变更 | 审批 | ask 权限等待确认，取消时不得进入文件写入。 | [`server/engine.ts#L452–461`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L452-L461) · `const save = async` |
| 确认 | 替换 | 再次比较磁盘文本，再通过同目录临时文件写入。 | [`server/store.ts#L245–264`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/store.ts#L245-L264) · `export function applyChange` |

### 如何验证冲突保护

在等待审批期间用另一个编辑器改变同一文件，再同意模型写入。文件内容不同会阻止应用旧变更。撤销会交换 before 与 after 做相同检查。撤销模型创建的新文件时，原始 before 为空，符合条件的文件会被删除。

源码见 [`server/main.ts#L331–342`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L331-L342) · `case "undo":`

> **注意**　这里是文本比较和临时文件替换。没有跨进程文件锁，也没有把文件系统和数据库放进同一事务。Shell、MCP 与手工修改不会自动成为可撤销的模型写入。

### 如何处理输入附件与交付

@ 可以引用工作区文件或同工作区其他会话。Office 格式解包后在浏览器提取段落和单元格，作为文本提供给模型。图片要求选择支持视觉的模型。present 工具确认路径可读后，客户端按文件路径展示预览与下载入口。

源码见 [`web/preview.ts#L20–33`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/preview.ts#L20-L33) · `export function office`

源码见 [`web/app.ts#L2310–2323`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L2310-L2323) · `async function reference`

源码见 [`server/engine.ts#L464–471`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L464-L471) · `Show a workspace deliverable`

PDF 使用浏览器预览。Office 预览不保留原始分页、图表、宏或全部样式。导入与预览都应使用可信文件。

### 为什么会出现另一个编辑器修改的文件？

当工作区根目录有 .git 时，普通可写主会话在执行前后采样 Git 状态，按路径、状态、大小和修改时间比较。在同一个时间窗口内产生的其他进程修改也会显示。每次运行只保留最近的状态差异，审批过的工具写入仍单独留存。

源码见 [`server/worktree.ts#L14–31`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/worktree.ts#L14-L31) · `export async function snapshot`

源码见 [`server/worktree.ts#L65–82`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/worktree.ts#L65-L82) · `export function compare`

Git 采样只保留元数据。超出 2000 条、超时或 Git 不可用时会跳过。子目录工作区、Git 忽略的文件、修改又还原的文件或保留相同时间与大小的修改可能无法检测。它不能替代完整文件备份。

[回到目录](#从这里开始)

<a id="history"></a>

## 10. 搜索、回退和压缩分别保留了什么？

SQLite 使用 WAL 日志模式。records 按类型和 ID 保存 JSON 对象，messages 按会话和递增序号保存消息。工作区在磁盘上，历史、模型列表和任务在数据目录的 pi.sqlite。

源码见 [`server/store.ts#L57–63`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/store.ts#L57-L63) · `this.db = new DatabaseSync`

| 操作 | 保留内容 | 影响范围 |
| --- | --- | --- |
| 分支 | 复制指定范围内的历史 | 独立会话，不复制磁盘快照 |
| 回退 | 保留所选用户消息前的记录 | 清除后续评价、旧压缩边界和错误 |
| 压缩 | 原始消息与前文摘要同时存在 | 下次请求只拼接摘要和边界之后的消息 |
| 归档 | 完整会话 | 通过侧栏筛选重新查看 |
| 导出 | Markdown 或会话 JSON | 下载前检查文件中的敏感内容 |

源码见 [`server/main.ts#L277–292`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L277-L292) · `case "truncate":`

源码见 [`server/engine.ts#L1318–1338`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1318-L1338) · `async compact(`

压缩把已有摘要和新增消息整理为最长 36000 字符的输入。生成期间若消息条数发生变化或会话又在运行，摘要不会写入。压缩存在信息损失，完整记录仍可用于回溯。

### DeepSeek 聊天导入

导入对话框读取 JSON，或从 ZIP 的 chat_sessions 路径选取 JSON。后端从 current_message_id 沿 parent_id 反向遍历，保留问答内容后恢复时间顺序。其他分支、历史工具执行与原始授权不会导入。

源码见 [`server/import.ts#L15–31`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/import.ts#L15-L31) · `export function conversation`

源码见 [`web/preview.ts#L71–83`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/preview.ts#L71-L83) · `async function readChatFiles`

### 如何重查耗时

轨迹按用户消息划分轮次。服务端用单调计时器记录模型消息与工具执行起点，在消息结束时保存 durationMs。界面支持关键词检索、折叠和等宽切换。色条是各事件相对长度，不能当成整轮墙钟时间。

源码见 [`server/engine.ts#L1246–1255`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1246-L1255) · `const starts = new Map`

源码见 [`web/app.ts#L943–957`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L943-L957) · `function trajectory`

[回到目录](#从这里开始)

<a id="team"></a>

## 11. 主会话如何把任务交给另一个模型？

从对话顶部进入子会话与工作流。单次委派会创建新的只读子会话，可选择复制安全的历史。模型发起的委派默认使用子会话模型设置，未指定时回落到主会话模型。

源码见 [`server/engine.ts#L345–363`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L345-L363) · `  childSession(`

### 模型如何同时处理委派和主任务？

模型调用 subagent 启动一个独立的只读子会话。subagent_fork 会带入父会话中已经配对的历史消息并沿用父模型。子会话立即得到名称和 ID，模型发起的委派每个主会话最多同时运行六个。工作台顶部点「子会话与工作流」，可以查看、打开或停止正在运行的成员。

源码见 [`server/agents.ts#L49–66`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/agents.ts#L49-L66) · `  start(`

list_agents 返回主会话 lead 和直属成员。send_message 可以给运行中的成员补充要求，也可以让空闲成员再执行一轮。由模型启动的具名成员可向 lead 发送进展。这里限制为一层，不能向另一个主会话的成员发消息。

源码见 [`server/agents.ts#L84–103`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/agents.ts#L84-L103) · `async send(`

主会话用 wait_agent 等待报告，默认 30 秒，范围为 10 秒至 1 小时。用户插话或后台命令结束也能提前结束等待。messages 是本次取到的报告，more 表示还有未读报告。主会话已结束时，未领取的报告可以触发下一轮。报告队列保存在内存，子会话历史保存到数据库。

源码见 [`server/agents.ts#L171–187`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/agents.ts#L171-L187) · `async wait(`

源码见 [`test/app.test.ts#L388–401`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/app.test.ts#L388-L401) · `async fork returns`

### 顺序工作流

可以先让第一个子会话整理需求，再让第二个子会话给出测试项。每个步骤启动新子会话，后续步骤得到前面输出的末尾片段。最多六步，有一步未完成便停止。显式启动的工作流会保存各步结果。

源码见 [`server/engine.ts#L422–446`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L422-L446) · `async workflow(`

### 任务板与目标

任务板保存在根会话。任务可分配给根会话或它的子会话，每项任务可依赖一项前置任务。单独更改任务状态不会隐式启动模型。下面的结果来自依赖规则。

| 操作 | 判定 |
| --- | --- |
| 安排 B 依赖 A，A 未完成，启动 B | 拒绝，前置任务仍在进行 |
| 让 A 依赖已经依赖 A 的 B | 拒绝循环依赖 |
| 先完成 A，再启动 B | 允许 |
| B 仍在执行时将 A 重置为未完成 | 要求先重置下游任务 |

源码见 [`server/team.ts#L26–40`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/team.ts#L26-L40) · `let cursor = dependency`

会话目标可自动推进一至五轮。每轮结束都重新检查目标、暂停标记、取消状态、模式、父子关系和步数。暂停目标可阻止下一轮，正在执行的请求需要用停止按钮中断。

源码见 [`server/engine.ts#L1284–1299`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1284-L1299) · `for (let round = 1`

[回到目录](#从这里开始)

<a id="terminal"></a>

## 12. 终端、后台任务和会话有什么关系？

终端进程属于服务端，侧栏是它的查看器。用 PowerShell 或 Bash 输入 echo PI_TERM_OK，收起侧栏，再切回终端。看到之前的输出后，还可以在同一台设备的另一标签页接管输入。

源码见 [`server/process.ts#L42–59`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/process.ts#L42-L59) · `export class Terminals`

源码见 [`web/app.ts#L1935–1952`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L1935-L1952) · `async function terminal(`

### 终端和后台任务的差别

| 行为 | 交互终端 | 后台命令 |
| --- | --- | --- |
| 通道 | WebSocket 传入按键、列数和行数 | HTTP 启动或模型工具调用 |
| 输出 | 每个终端保留最后 131072 个字符 | 默认保留最后 64000 个字符 |
| 断开 | 无标签页连接后最多再保留 15 分钟 | 可独立运行到结束、超时或手工停止 |
| 权限 | 设备和工作区相同才可连接 | 模型命令按会话权限审批 |

全局最多保留 16 个终端。多个页面可以同时看输出，同一时间只有一个页面能输入。结束终端、撤销对应 Cookie 或服务退出都不能保证再恢复这个进程。

源码见 [`server/process.ts#L112–118`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/process.ts#L112-L118) · `row.buffer =`

源码见 [`server/process.ts#L164–173`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/process.ts#L164-L173) · `if (msg.take)`

### 从命令到任务 ID

在当前会话打开工具面板的「后台任务」，运行下面的命令。换到同一工作区内另一个会话，再切回原会话。输出和停止按钮跟随原会话。没有关联会话的手动任务单独显示。浏览器刷新后会重新读取服务内存中的记录，服务重启后这些进程记录无法恢复。

**PowerShell · 观察运行与退出码**

```powershell
Write-Output '开始'; Start-Sleep -Seconds 8; Write-Output '完成'; exit 7
```

| 入口 | 何时返回 | 如何停止 |
| --- | --- | --- |
| 手动命令 | 立即获得 ID，默认 600 秒超时，设置可调 | 面板手动停止或等待超时 |
| 模型的前台命令 | 等待退出，支持后台任务的预设在等待超时后转入后台 | 转入后台前可取消该轮，精简模式超时终止 |
| 模型设置 run_in_background=true | 立即取得 job_id，前台等待上限不再限制运行时长 | 面板停止，或批准 job_kill |

源码见 [`server/jobs.ts#L311–328`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/jobs.ts#L311-L328) · `async execute(`

源码见 [`server/jobs.ts#L346–358`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/jobs.ts#L346-L358) · `if (options.allowPromotion)`

### 为什么看过页面后，模型还能读到输出？

服务以工作区和会话共同确定任务归属。页面通过 jobs 接口读取当前输出快照。只有模型启动的后台命令对同会话的 job_list、job_output、job_kill 可见。job_list 查看状态，job_output 才移动模型的读取位置。正在前台运行的命令不会出现在列表中。

源码见 [`server/jobs.ts#L56–72`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/jobs.ts#L56-L72) · `private visible(`

Windows 使用 PowerShell，Linux 使用 Bash。标准输出和错误输出合并，默认只保留末尾 64000 个 UTF-16 代码单元。单次读取最多 18000 个代码单元，转义较多时缩短。gap 表示部分未读内容已被淘汰。more 为真时应继续读取同一个 ID。

源码见 [`server/jobs.ts#L154–173`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/jobs.ts#L154-L173) · `const gap =`

**模型工具 · job_output 参数示例**

```text
{
  "job_id": "替换为当前会话的任务 ID",
  "wait": true,
  "timeout_ms": 30000
}
```

等待默认关闭。开启后最多等 600 秒，未指定时等 30 秒。超时或用户插话会结束本次等待，命令可以继续。模型任务自然结束后，已领取的结果不会再触发通知。未领取的结果在主会话空闲、未归档、上轮成功且允许工具时可触发新模型调用。手动任务和主动停止的命令不会触发这一流程。

源码见 [`server/engine.ts#L131–153`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L131-L153) · `  notifyOwner(`

> **注意**　后台命令与子会话通知共享连续三轮自动唤醒上限。自动唤醒会产生模型用量，写入和命令需确认。终端和手动命令拥有本机进程权限，仅应交给可信用户。

### 后台输出什么时候更新？

Jobs 合并同一工作区和会话 120 毫秒内的变化，通过 SSE 发出更新。顶部展示运行数和总数。浏览器只接受最后一次面板请求的结果，避免切换会话时旧响应覆盖当前输出。

源码见 [`server/jobs.ts#L38–47`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/jobs.ts#L38-L47) · `private changed(`

源码见 [`web/app.ts#L2050–2066`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L2050-L2066) · `async function renderJobs`

源码见 [`test/jobs-browser.ts#L48–59`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/jobs-browser.ts#L48-L59) · `await open(b.id)`

[回到目录](#从这里开始)

<a id="automation"></a>

## 13. 自动化任务怎样避免重复启动？

后台任务运行一条操作系统命令。自动化任务保存一条提示词及其执行时间，到期后交给指定的 Pi 会话。可以选择单次、分钟间隔、五段 Cron 或包含时区的日历规则。主服务每两秒扫描一次任务。

源码见 [`server/schedule.ts#L85–104`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/schedule.ts#L85-L104) · `export function nextTime`

源码见 [`server/main.ts#L657–661`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L657-L661) · `engine.tick()`

### 按每月最后一个工作日执行

**RRULE · 每月最后一个周一至周五，上海时间早上八点**

```text
DTSTART;TZID=Asia/Shanghai:20250901T080000
RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1
```

这里按星期过滤，法定假日和调休需要另行安排。DTSTART 使用 TZID 地区名或结尾带 Z 的 UTC 时间。规则不接受秒级频率，COUNT 上限为 1000，不能与 UNTIL 同时出现。服务器先检查字段，再用 rrule-temporal 计算下一次未来时刻。Cron 单独使用 cron-parser 和对应的时区。

源码见 [`server/schedule.ts#L6–21`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/schedule.ts#L6-L21) · `export function repeat`

源码见 [`test/app.test.ts#L635–647`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/app.test.ts#L635-L647) · `RRULE respects timezone`

### 任务投递到哪个会话？

| 页面选择 | 模型 target | 上下文 |
| --- | --- | --- |
| 已有会话 | this_session | 模型投给自身，页面可选同一工作区的主会话，沿用它的模型和历史 |
| 首次新建，之后复用 | new_once | 第一次创建独立会话，后续使用保存的目标 ID |
| 每次新建会话 | new | 每次独立执行，历史互不混合 |

源码见 [`server/engine.ts#L242–261`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L242-L261) · `if (t.target === "this_session")`

源码见 [`web/app.ts#L1641–1659`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/web/app.ts#L1641-L1659) · `function taskDialog(`

任务执行前设置 running，避免同一个任务并发。若目标正忙，到期任务保留到目标空闲再执行一次，手动运行会提示正在执行。下一次从实际触发时间往后计算，不逐次补跑漏掉的周期。最后一次执行后任务进入已结束。删除被绑定的会话前，需移除或改投关联任务。

源码见 [`server/engine.ts#L267–287`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L267-L287) · `async runTask`

对于完全访问的已有会话，自动运行时按修改前询问处理，原权限设置不变。只读和计划限制继续生效。查看记录可回到对应会话，同一目标的重复执行仍分开显示。保留最近 50 条执行记录。重启时重置残留运行标记并记下中断。

源码见 [`server/engine.ts#L1139–1144`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1139-L1144) · `if ((scheduled || jobWake)`

源码见 [`server/engine.ts#L304–317`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L304-L317) · `task.receipts =`

源码见 [`test/app.test.ts#L703–721`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/app.test.ts#L703-L721) · `automatic due delivery`

> **提示**　用未来的触发时间保存任务并点两次立即运行，每次等上一轮完成。对比查看记录中的会话 ID，可以检查是否复用。调度器在单个服务内运行，同一数据目录只启动一个实例。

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

源码见 [`shared/catalog.ts#L12–26`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/shared/catalog.ts#L12-L26) · `const catalog`

源码见 [`server/engine.ts#L543–552`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L543-L552) · `Read a workspace skill`

### MCP 握手与执行

服务端通过标准输入输出传递 JSON-RPC。先 initialize，再发送初始化完成通知并请求 tools/list。根据工具规格生成 Pi 工具。调用模型请求的 MCP 工具时发送 tools/call。配置中不要直接写入可共享的密钥。

源码见 [`server/process.ts#L274–286`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/process.ts#L274-L286) · `await call("initialize"`

源码见 [`server/engine.ts#L1093–1111`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1093-L1111) · `const name = "mcp__`

### 网页搜索与查看

设置中支持 SearXNG 请求地址、结果数量、搜索次数和独立开关。查询前显示主机及关键词。网页正文工具要求确认 URL，禁止自动跳转且限制读取量。浏览器面板为单独的 HTTPS 沙盒 iframe，目标站点可拒绝嵌入。

源码见 [`server/engine.ts#L924–943`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L924-L943) · `const endpoint = settings.searchUrl`

> **注意**　仅在本机配置可信 MCP 程序。探测本身已经会启动进程。自动化验证使用测试用 stdio 服务，未代表全部第三方协议或外网搜索服务。

[回到目录](#从这里开始)

<a id="checks"></a>

## 15. 怎样区分模型、工具和界面故障？

先运行确定性的本地测试，再让真模型读取随机编号，最后用真实浏览器重做一次。三组验证各自记录证据。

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
npm run verify-codex-job
```

> **实测**　在 Windows 和 Node.js 24.22 上运行 npm test，30 项测试通过。Edge 与本地 Qwen3 另行核验 RRULE 创建、手动执行和查看记录，随后验证读取文件、刷新页面、批准写入和撤销。自动化测试中的模型夹具与真实模型分开运行。

### 模型调用了 read，为什么回答为空？

曾有一次 Qwen2.5 请求得到空的工具文本。该次未记录参数，不能归因到某一个模型参数。检查代码时发现显式 limit=0 会让原有切片始终为空，已单独修复和回归。现在零值使用默认行数，起点超出文件行数时会提示重试。真模型检查打印 read 参数，仍要求返回文件内真实编号。

源码见 [`server/engine.ts#L473–492`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L473-L492) · `Read a UTF-8 workspace`

源码见 [`test/app.test.ts#L148–159`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/app.test.ts#L148-L159) · `a model supplying explicit zero`

| 症状 | 先查什么 | 验证方法 |
| --- | --- | --- |
| 没有工具调用 | 预设、模型能力、提示 | 检查轨迹中是否存在工具名和参数 |
| 有工具、无文本 | 文件路径、读取行号和审批 | 展开工具输入和输出，直接对照文件 |
| 等待很久 | 模型冷启动或待确认请求 | 查看待确认标记以及服务端日志 |
| 刷新后内容不见 | 消息是否结束、数据目录是否变化 | 对比 /api/history 和 SQLite 目录 |
| 终端只读 | 其他标签页持有控制权 | 点击接管输入，再用原标签页复查 |

### 浏览器和进程级回归

浏览器脚本使用新的临时工作区，安装目录插件、创建自动化、预览 DOCX、验证交互终端回显与重新接管，再核验文件回复、右键菜单、轨迹、反馈和团队板。390 像素宽度的断言检查横向溢出，没有覆盖所有移动设备。

源码见 [`test/browser.ts#L153–160`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/browser.ts#L153-L160) · `const second = await`

源码见 [`test/browser.ts#L234–244`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/browser.ts#L234-L244) · `width: 390`

进程重启测试在相同数据目录重新启动 Node 服务。MCP 使用本机受控 stdio 测试程序。自动化中的 HTTP 模型夹具可以稳定覆盖拒绝、允许、冲突和取消，真实模型通过独立命令验证。

源码见 [`test/app.test.ts#L533–544`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/app.test.ts#L533-L544) · `restart keeps session history`

源码见 [`test/app.test.ts#L550–560`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/app.test.ts#L550-L560) · `MCP stdio discovery`

### 审批和撤销能否真正改变磁盘？

> **实测**　Edge 使用本机 Qwen3 8B 在临时工作区创建 result.txt。测试在审批前确认文件不存在，比较模型提出的完整差异，通过审批后读到 PI-50c6c58e。再从变更侧栏撤销，文件消失。

写入测试选用精简模式和修改前询问。仅在审批类型、文件路径和随机内容符合本次预期时点击对应审批按钮。模型换行、解释性内容或改用其他工具都会导致验证失败。

源码见 [`test/real-write.ts#L44–61`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/real-write.ts#L44-L61) · `assert.equal(req.kind`

### 怎样证明模型确实使用了后台命令？

verify-codex-job 在临时工作区生成随机值。脚本只批准一次与预期完全相同的文件读取命令，检查后台状态、job_id、job_output 返回文本、退出码、最终模型与回答。模型可以拒绝或偏离提示，任一断言失败都会使脚本退出。

源码见 [`test/real-job.ts#L36–45`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/real-job.ts#L36-L45) · `const allow =`

源码见 [`test/real-job.ts#L54–67`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/real-job.ts#L54-L67) · `const jobId =`

[回到目录](#从这里开始)

<a id="deploy"></a>

## 16. Docker 模板会保存哪些数据？

容器模板采用两阶段构建。构建阶段锁定依赖并编译前端，运行阶段在 Node 24 镜像中使用非 root 用户和 tini。容器只将 8787 发布在宿主机回环地址，工作区和数据目录各有一个命名卷。

源码见 [`Dockerfile#L1–20`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/Dockerfile#L1-L20) · `FROM node:`

源码见 [`compose.yaml#L6–24`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/compose.yaml#L6-L24) · `ports:`

**PowerShell · 在有 Docker 的机器运行**

```powershell
$env:PI_TOKEN = node -p "require('node:crypto').randomBytes(32).toString('hex')"
docker compose up -d --build --wait
docker compose ps
curl.exe -fsS http://127.0.0.1:8787/healthz
docker compose restart
docker compose up -d --wait
docker compose down
```

打开本机服务，输入环境中的令牌。在重启之前创建 demo.txt 和会话，重启之后再次登录检查两者。停止时保留命名卷。服务重新启动后需要重新登录，浏览器 Cookie 无法恢复旧进程的设备表。

容器默认从 host.docker.internal 访问宿主机模型。若本机模型只允许回环连接，需选择容器能访问的受信端点。容器内 localhost 指向容器自身。已有数据库会保留之前的模型地址。

> **注意**　交付环境没有 Docker 引擎。上面是部署和验收步骤，未执行镜像构建或容器重启。ci/verify.yml 保留为手动模板，未启用 GitHub Actions，也没有扩大 GitHub 授权。

源码见 [`ci/verify.yml#L22–34`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/ci/verify.yml#L22-L34) · `docker compose up`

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

### 如何避免后续只更新其中一种格式

guide.json 是两种阅读版本的共同输入。repo-guide 生成 HTML 和离线 ZIP。scripts/guide-markdown.ts 将章节、表格和证据转换为 GitHub 可展示的 Markdown。修改来源后同时重新生成，并校验链接、正文和 ZIP。

源码见 [`scripts/guide-markdown.ts#L57–75`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/scripts/guide-markdown.ts#L57-L75) · `function block(`

源码见 [`server/docs.ts#L13–29`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/docs.ts#L13-L29) · `export function serveDocs`

**PowerShell · 维护和自测**

```powershell
$builder = "$HOME/.codex/skills/repo-guide/scripts/build.py"
python -X utf8 $builder guide.json . docs --check
python -X utf8 $builder guide.json . docs
npm run docs:markdown
npm run docs:check
npm run verify-docs
npm test
```

浏览器测试从工作台菜单进入页面，逐章确认标题和可见正文，再对磁盘上的 HTML 做同样检查。服务测试检查未登录提示、只读文字入口、未知路径响应和 ZIP 内网页一致性。

源码见 [`test/docs.ts#L39–61`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/docs.ts#L39-L61) · `for (const doc of [online, offline])`

源码见 [`test/integration.test.ts#L39–55`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/test/integration.test.ts#L39-L55) · `docs require login`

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

源码见 [`server/main.ts#L119–131`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/main.ts#L119-L131) · `async function api(`

源码见 [`server/engine.ts#L1137–1152`](https://github.com/baozibz/pi-dsh-web/blob/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a/server/engine.ts#L1137-L1152) · `async run(id:`

### 上游行为与本项目的对应关系

上游 Web 装配中的 145 个配置 ID 包含 121 个插入行，也有配置覆盖和禁用项。仓库中的 FEATURES.md 为每一项提供上游行号、适配说明和本地代码入口。配置表无法替代端到端验收，不能把行数换算成功能覆盖率。

这里以独立 HTTP 服务替代 Cordis 宿主，以 Pi 原生工具替代 DSH 工具注册，以 DOM 和 TypeScript 管理页面。上游通用 PTC 运行时、动态 Cordis 扩展、官方登录、云端同步、远程设备桥接、系统级沙箱和原生 Office 组件仍存在差异。

[官方 Web 配置](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml) · [上游五套预设](https://github.com/deepseek-ai/deepseek-harness/tree/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets) · [本仓库逐项对照](https://github.com/baozibz/pi-dsh-web/blob/main/FEATURES.md) · [核心行为核查与缺口](https://github.com/baozibz/pi-dsh-web/blob/main/CORE-AUDIT.md) · [回到验证](#checks)

### 维护这份导读

源码引用绑定到指定提交。后续迭代先更新根目录的 guide.json，核对 source 和 trace 的路径、行号与短词，再用 repo-guide 的 build.py 执行检查和构建。离线网页与 ZIP 不嵌入私有源码。外部源码链接需要网络和相应的仓库访问权限。

[回到目录](#从这里开始)
