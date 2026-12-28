# Pi DSH Web

基于 **Pi Agent Core + Pi AI + TypeScript** 的单用户编程工作台。浏览器中可以与模型对话、批准工具调用、编辑工作区文件、使用终端、运行自动化任务。服务由 Node.js 直接启动，无需安装 DeepSeek Harness、Electron 或 DSH CLI。

以 [DeepSeek Harness Web 源码版本 e018ed8](https://github.com/deepseek-ai/deepseek-harness/tree/e018ed8b99eca2bef24dcd5299146e4e9ab002c4) 为功能对照。当前是独立实现，仍有功能差异，见下文。

**[接入 OpenCode](OPENCODE.md)** · **[架构图解](ARCHITECTURE.md)** · [六页图册 PDF](docs/architecture.pdf) · **[中文图解手册](docs/README.md)** · [逐项功能对照](FEATURES.md) · [离线阅读与下载排查](docs/README.md#docs) · [导读源文件](guide.json) · [浏览器自测](test/browser.ts)

**只想看文档？** 直接打开[图解手册](docs/README.md)，无需下载文件或启动服务。提示「未知文件格式（guide.zip）」时，页面可能正在尝试预览压缩包。可改用下方的[单页阅读](#选择阅读方式)。

![Pi 工作台首页](assets/home.png)

## 本地启动

准备 Node.js 24.9 或更高版本、npm 和 Git。公开仓库可以直接用 Git 克隆。使用本机 Codex 时可直接看 [Codex 配置](#使用已登录的-codex)。默认模型使用 Ollama 的 OpenAI 兼容接口。先用 `ollama list` 确认本机已有模型。未安装默认模型时可以运行 `ollama pull qwen2.5:7b`。若服务未运行，在另一个终端执行 `ollama serve`。

```sh
git clone https://github.com/baozibz/pi-dsh-web.git
cd pi-dsh-web
npm ci
npm start
```

`npm start` 会先运行类型检查并打包前端。打开终端打印的完整地址。未设置固定令牌时，地址中包含一次启动期间有效的登录令牌，请勿分享。默认地址为 `http://127.0.0.1:8787`。

1. 通过右上角面板，在默认工作区创建 `note.txt`，输入随机编号并保存。
2. 发送「用 read 工具读取 note.txt，原样返回里面的编号」。
3. 展开工具结果核对编号，切换到轨迹查看参数与返回值，再刷新页面检查历史。

![本机 Qwen3 使用 Pi 工具读取随机编号的浏览器实测](assets/chat.png)

## 切换 Pi 和 OpenCode

默认使用 Pi。要让 OpenCode 调度模型请求和工具调用，在运行服务的机器上安装支持 ACP 的 OpenCode CLI，把原生可执行文件的绝对路径写入根目录 `.env` 的 `PI_OPENCODE_BIN`。重启服务后，在输入框上方点 **Pi → OpenCode**，右下角仍可选择 Codex、本机 Ollama 或兼容模型。切换前请等待当前一轮结束。

两个后端共用工作台的历史、审批、文件工具、插件和后台任务。OpenCode 每次提示使用独立进程，不导入用户的 OpenCode 登录和插件。详见[安装命令、真实截图、时序图和故障排查](OPENCODE.md)。Docker 用户可选用[只读挂载 Linux CLI 的覆盖模板](OPENCODE.md#docker-可选配置)。

## 接入模型

### 使用已登录的 Codex

在本机 Codex 已登录 ChatGPT 的情况下，可在根目录 `.env` 中配置 `PI_CODEX_MODEL=gpt-6.3-astra`。该 ID 是本次测试使用的模型，具体取决于当前账号和 Pi 模型目录。重启后新建会话，在输入框右下角确认所选模型。旧会话沿用原模型。详见 [Codex 登录与连接排查](docs/README.md#codex)。

服务通过 Pi 的 Codex Responses 提供方访问固定的官方端点。它读取当前操作系统用户的 Codex 登录，密钥不会放进项目数据库或返回浏览器。登录和续期仍由 Codex 负责。使用云端模型时，提交的内容和工具结果会发给相应服务。

### 使用本地模型或兼容 API

没有 `.env` 时，先复制 [.env.example](.env.example) 为 `.env`。已有 `.env` 时保留原配置，按需更新下列变量。已有系统环境变量优先。也可在左下角「更多 → 模型与密钥」添加模型并测试连接。

| 变量 | 用途 |
| --- | --- |
| `PI_BASE_URL` | OpenAI Chat Completions 根地址，本地默认 `http://127.0.0.1:11434/v1` |
| `PI_CODEX_MODEL` | 可选。指定 Codex 模型 ID，启动时同步受管模型并优先列出 |
| `PI_MODELS` | 模型 ID，多个以逗号分隔，例如 `qwen3:8b,qwen2.5:7b` |
| `PI_API_KEY` | 上述兼容服务的密钥。Ollama 本地默认无需提供 |
| `DEEPSEEK_API_KEY` | 初次初始化时额外载入 Pi 内置 DeepSeek 模型目录 |
| `PI_SEARCH_URL` | 可选的 SearXNG 搜索端点，需支持 JSON 输出 |
| `PI_WORKSPACE` | 本地允许选择的文件树根，默认 `.workspace` |
| `PI_DATA` | SQLite 数据目录，默认 `.data`，必须位于工作区外 |
| `PI_TOKEN` | 固定访问令牌，至少 16 字符。留空时仅允许本机监听 |
| `PORT` | 默认 8787 |

兼容接口的环境模型列表用于首次创建数据库。Codex 受管模型在每次启用时注册。后续修改模型地址和 ID 请使用设置页面。环境凭据随服务进程读取。通过页面手工录入的密钥明文保存在本机数据库，优先使用环境变量。

## Docker Compose

需要 Docker Engine 与 Compose v2。下面命令使用 PowerShell 生成令牌，终端重启后需重新设置或通过受保护的 `.env` 保存。

```powershell
$env:PI_TOKEN = node -p "require('node:crypto').randomBytes(32).toString('hex')"
docker compose up -d --build
docker compose ps
curl.exe -fsS http://127.0.0.1:8787/healthz
```

打开 [本机服务](http://127.0.0.1:8787)，输入 `$env:PI_TOKEN` 的值。容器以非 root 用户运行，仅将端口发布到主机回环地址。数据和工作区分别保存在 `pi-data`、`pi-workspace` 命名卷。停止用 `docker compose down`，保留卷。

- 容器使用 `http://host.docker.internal:11434/v1` 连接宿主机。仅监听宿主机回环的 Ollama 在部分 Linux 网络环境下不可达，请指定容器可访问的受信端点。
- 要访问现有项目，将 [compose.yaml](compose.yaml) 中的 `pi-workspace:/workspace` 替换为专用目录的绑定挂载，并确认容器内 UID 1000 有相应权限。
- [Dockerfile](Dockerfile) 也可通过 `docker build -t pi-dsh-web:local .` 打包。[验证模板](ci/verify.yml) 包含镜像构建、鉴权、重启和持久化检查。模板没有启用，本次环境没有 Docker 引擎，未实测容器构建。

## 架构总览

浏览器提交消息，Node 服务验证身份并组装本轮工具。默认后端 Pi 把模型请求交给工具执行器，再将结果送回模型。网页通过 SSE 接收回复。交互终端另走 WebSocket。

![浏览器、Node 服务、Pi 和 OpenCode 执行后端、模型端点、工具与 SQLite 的连接](assets/architecture/overview.svg)

从[一次调用的时序](ARCHITECTURE.md#sequence)继续，或直接看[插件重载](ARCHITECTURE.md#reload)、[后台进程](ARCHITECTURE.md#jobs)、[自动化和委派](ARCHITECTURE.md#delegation)、[部署和存储](ARCHITECTURE.md#storage)。工作台「更多 → 使用文档」首页可下载六页 PDF。

## 功能范围

[核心功能核查](CORE-AUDIT.md)逐项列出上游源码、Pi 实现、实测证据和剩余差异。当前仍未完全复刻 DSH Web。

| 模块 | 当前可用功能 |
| --- | --- |
| 会话 | 流式输出、思考与工具轨迹、停止、排队、插入、搜索、置顶、归档、分支、回退、重试、压缩、导出 Markdown |
| 工作区 | 新建目录、文件搜索、读写、图片、文档预览、按回合比对 Git 状态、查看差异、模型修改撤销、交付文件 |
| Agent | 五套预设、计划预览与执行、权限确认、目标续跑、共享任务板、多项前置、版本冲突与写入范围提醒、待办、角色、异步只读委派、等待与回传、顺序工作流 |
| 扩展 | 可热重载的 TypeScript 插件、按模式选择内置工具组、本地指令和技能、内置发现目录、MCP stdio 服务配置和探测、可选网页搜索 |
| 自动化 | 单次、按分钟、Cron 或 RRULE。支持投递到已有会话、首次新建后复用、每次新建，保留最近 50 条运行记录 |
| 后台任务 | 按会话查看、增量读取、等待、前台超时转后台、停止和完成通知。刷新保留，重启服务后丢失任务记录 |
| 工具面板 | 多终端、Shell 选择、重连、跨标签页接管输入、会话活动、后台任务实时输出、文件、变更、大纲和受限网页查看 |
| 设置 | 主题、模型、上下文、系统指令、步骤上限、命令超时、网页工具、用量、快捷键录制和设备撤销 |

与原版的主要差异包括官方账号登录与云同步、远程设备桥接、官方插件市场和 Cordis 插件兼容、桌面原生浏览器及 Office 高保真渲染。Office 预览提取正文或单元格。导入仅恢复导出记录中当前分支的问答文本。工作流按顺序执行只读子会话。未实现完整的 DSH 事件日志、沙盒和所有插件协议。

## 试用运行时插件

在「插件 → 运行时插件」启用随附的「文本统计」。回到标准模式的普通主会话，输入 `/textstats.count` 并回车，检查草稿后加上 `Pi 统计` 再发送。批准模型调用 `pi__textstats__count` 后，默认结果为 4 个字符、2 个汉字、1 个非空行。

![运行时插件的配置、快捷入口和工具组](assets/guide/runtime.png)

要写自己的插件，在服务所在项目目录执行以下命令。

```sh
npm run plugin:new -- my-count
```

打开输出目录里的 `plugin.json` 和 `index.ts`。在插件页重新扫描并启用，修改代码后再扫描、重载。默认路径为 `.data/extensions/my-count/`。插件可注册 Pi 工具、系统提示词、斜杠指令和侧栏按钮。六个内置工具组也能按模式启停。配置保存在 SQLite，影响所选模式下的所有会话。

**只运行可信插件。** 插件在 Node Worker 中拥有服务账号的主机权限。入口文件和清单的版本检查不涵盖依赖。运行时插件采用本项目接口，无法直接安装 Cordis 包。详见[插件开发与故障排查](docs/README.md#extensions)、[接口定义](shared/extensions.ts)和[示例代码](server/extensions/textstats/index.ts)。

## 三个可以直接试的操作

- **切换会话后接着写。** 在工作区 A 的新会话输入文字并选一个附件，再去 B。B 的输入框不会带走这些内容。回到 A 可继续编辑。同一标签页刷新后可恢复最近 16 份普通文字草稿，附件和超过 65,536 个 UTF-16 代码单元的文字仅留在页面内存。
- **确认下一条会执行什么。** 模型运行时，按 Enter 追加任务，按 Ctrl + Enter 插话。输入框上方列出等待顺序，切出再回来也能看见。发送失败后，未修改的内容在同页重试会复用请求 ID。[等待与重试的边界](docs/README.md#browser)
- **找出失败的后台命令。** 打开工作区面板的「任务」，选择「已失败」，输入关键字筛选输出。可下载当前任务的全部保留日志。若开启令牌遮盖，复制和下载也使用这项设置。服务重启会清空后台日志，请提前保存。[日志续读与保留规则](docs/README.md#terminal)

![按状态筛选、查看和下载命令输出](assets/guide/jobs.png)

## 试用共享任务板

在主会话输入 `/team`，点击「开启团队协作」。先添加「核对编号」和「确认格式」，再添加「更新报告」，把前两项都勾为前置。依次认领、完成前两项，观察第三张卡从「被阻塞」变成「可认领」。

打开工作区面板的「会话」页可以跟踪进度。指派只更新负责人，需另外通知成员开始工作。多端同时编辑时，旧版本保存会被拒绝。详见[图解与模型工具示例](docs/README.md#team)和[上游行为核查](CORE-AUDIT.md#团队共享任务)。

## 中文图解手册

用一个文件走完「读取 → 审批 → 写入 → 撤销 → 后台核对」。手册包含 6 张架构图和 12 张工作台截图，带标号的图片可对照下方操作。截图中的 `demo` 是隔离的本机测试服务，文件和命令由 Pi 实际执行。

| 想解决的问题 | 从这里开始 |
| --- | --- |
| 怎么确认模型真的读过文件？ | [读出第一个编号](docs/README.md#start) · [工具调用和返回值](docs/README.md#engine) |
| 想用 OpenCode 跑同一次读取？ | [切换后端和验证结果](OPENCODE.md) · [两种后端的调用过程](docs/README.md#engine) |
| 允许一次会写入什么，能撤销吗？ | [权限选择](docs/README.md#profiles) · [逐行看差异与冲突](docs/README.md#files) |
| 页面刷新后，哪些内容还在？ | [事件与重连](docs/README.md#browser) · [历史和压缩](docs/README.md#history) |
| 关闭侧栏会终止后台命令吗？ | [后台任务、等待和停止](docs/README.md#terminal) |
| 如何复用子会话或定时运行？ | [异步委派与依赖](docs/README.md#team) · [自动化与执行记录](docs/README.md#automation) |
| 遇到空回复、审批等待或任务不见了？ | [按症状排查](docs/README.md#checks) |

### 选择阅读方式

| 阅读环境 | 入口 |
| --- | --- |
| GitHub 和本地编辑器 | [完整中文手册](docs/README.md)，可直接阅读，无需运行脚本 |
| 运行中的工作台 | 登录后点「更多 → 使用文档」，默认地址为 [本机导读](http://127.0.0.1:8787/docs/) |
| 架构图册 | [直接读图解](ARCHITECTURE.md)，或打开 [PDF](docs/architecture.pdf) 放大打印，每页一张图 |
| 离线单页 | 已克隆项目时，双击 `docs/index.html`。工作台的文档首页也可点「保存单页」，用浏览器打开下载的 `pi-dsh-guide.html` |
| 完整离线包 | [下载 ZIP 原文件](https://raw.githubusercontent.com/baozibz/pi-dsh-web/main/docs/guide.zip)，先解压，再打开 `index.html`。另外两个 JSON 文件供程序读取 |

单页包含全部正文、架构图和截图。没有安装工作台时，也可以在 PowerShell 中用下面的命令把单页保存到当前目录。GitHub 源码链接需要联网，公开仓库无需登录。

```powershell
curl.exe -fL https://raw.githubusercontent.com/baozibz/pi-dsh-web/main/docs/index.html -o pi-dsh-guide.html
```

如果下载的是网页而非 ZIP，请勿直接改扩展名。见[如何判断下载内容](docs/README.md#docs)。

手册使用 [repo-guide](https://github.com/baozibz/repo-guide) 生成，包含 18 章和 258 处源码定位，对应 [8879f54](https://github.com/baozibz/pi-dsh-web/commit/8879f544156fc0a80ef6363e7f98770a3480a7ee)。HTML 版可以点图放大，沿关系图跳章，切换权限、前置进度、任务版本、超时和投递条件。Markdown 版用表格列出各组合。另见 [DSH Web 配置逐项对照](FEATURES.md) 和 [核心行为核查](CORE-AUDIT.md)。

### 更新手册

修改根目录的 `guide.json`，同步章节内容、引用、版本和图片说明。界面有改动时，先运行 `npm run docs:screens`，检查 `assets/guide`。这一步会重拍图片。修改[架构图源文件](scripts/guide-diagrams.ts)后，先用 `npm run docs:pdf` 更新图册。只改文字时无需重拍或重新打印。

使用 Node.js 24.9 或更高的兼容版本并运行 `npm ci` 后，可直接执行 `npm run docs:check` 检查现成文件。更新网页和压缩包还需要 Python 3.9 或更高版本以及 repo-guide。在项目根目录执行以下命令。脚本默认从 `~/.codex/skills/repo-guide/scripts/build.py` 加载生成器。不同安装路径可用 `REPO_GUIDE_BUILDER` 指定。

```sh
npm run docs:build
npm run docs:check
npm run verify-docs
```

## 测试与源码

准备改功能时先看[模块导览和执行流程](ARCHITECTURE.md#modules)。新增后端请看[适配器接口](server/agent.ts)，修改 HTTP 命令请看[命令注册](server/api/index.ts)。运行 `node --test test/boundaries.test.ts test/runtime.test.ts` 可以单独检查依赖方向、审批取消、历史配对、启动失败和退出清理。

```sh
npm run check
npm test
npm run real
npm run smoke
npm run verify-write
npm run verify-jobs
npm run verify-chat
npm run verify-team
npm run verify-extensions
# 已配置 PI_OPENCODE_BIN 时可执行，第二条会实际请求模型
npm run verify-opencode
npm run verify-opencode-real
# 已启用 PI_CODEX_MODEL 时可执行
npm run verify-codex
npm run verify-codex-job
npm run verify-codex-team
npm run verify-codex-extension
```

- `npm test` 使用临时目录和本机模型夹具，覆盖审批、文件冲突、停止、会话、自动化、MCP、工作流和进程重启。
- `npm run verify-opencode` 读取 `.env` 并运行 OpenCode 测试。要在 `npm test` 里运行所有 CLI 用例，请先在当前终端导出 `PI_OPENCODE_BIN`。未设置时会跳过需要 CLI 的用例。
- `npm run verify-opencode-real` 通过浏览器验证 OpenCode 和模型的真实工具调用、刷新持久化及切回 Pi。可用 `TEST_MODEL` 指定本机 Ollama 模型，未指定时使用 Codex。
- `npm run real` 实际调用本机 Ollama，默认使用 `qwen2.5:7b`，核对工具读取值和最终回答。
- `npm run verify-write` 用 Edge 和本机 Qwen3 实测写入审批。脚本比对随机文本的完整差异，确认审批前文件不存在、批准后内容一致、撤销后文件消失。
- `npm run verify-chat` 用两套独立的 Edge 场景验证草稿归属、重试、队列排序、刷新恢复和停止，使用可控的本地响应。
- `npm run verify-jobs` 用 Edge 检查会话隔离、输出截断、筛选和下载、退出码、停止和刷新。`npm run verify-codex-job` 让 Codex 发起后台读取，用 `job_output` 取回随机值并验证任务 ID。测试只放行一次指定的文件读取命令。
- `npm run verify-team` 在隔离工作区验证团队任务板、会话侧栏和多端编辑冲突。`npm run verify-codex-team` 调用真实 Codex 认领并完成任务，验证随机编号和版本变更，会消耗模型额度。
- `npm run verify-extensions` 用 Edge 验证配置、热重载、快捷指令和手机布局。`npm run verify-codex-extension` 使用已登录的 Codex 实测插件工具和随机标签，会消耗模型额度。
- `npm run smoke` 使用本机 Edge 与 `qwen3:8b` 验证 Web、终端和刷新恢复。可用 `TEST_MODEL` 指定已安装模型，通过 `BROWSER_CHANNEL` 选择浏览器。截图保存在忽略提交的 `test-results/`。

本次在 Windows 和 Node.js 24.22 上启用 OpenCode 1.19.6 后通过 63 项测试，没有跳过。另用 Edge 和本机 Ollama `qwen2.5:7b` 验证了 Pi 的工具读取、随机值回传和刷新恢复。此前使用 OpenCode 分别连接 Codex `gpt-6.3-astra` 和 Ollama `qwen2.5:7b`，两次都在浏览器里核对了工具读取的随机编号。

此前对默认 Pi 后端的验证也覆盖了真实模型。Codex `gpt-6.3-astra` 通过真实读取与结果核对。独立调用 `qwen2.5:7b` 和 `qwen3:8b`，两者都调用 read 并返回本轮文件中的随机值。Edge 还验证了快捷键冲突、侧栏调整、后台输出刷新、双标签页输入接管、DOCX 预览、回复另存、轨迹搜索、团队任务和 390 像素视口。曾有一次 Qwen2.5 调用得到空文本，已补充读取范围校验和显式零参数测试，复测通过。模型行为仍可能变化。

从 [Web 客户端](web/app.ts)、[HTTP 与事件服务](server/main.ts)、[会话执行](server/engine.ts)、[后端适配](server/backends.ts)、[工具装配](server/tools/index.ts)、[自动化投递](server/automation.ts)、[模型适配](server/models.ts)、[文件与存储](server/store.ts)、[终端和 MCP](server/process.ts)、[后台任务](server/jobs.ts)、[日历规则](server/schedule.ts) 和 [子会话](server/agents.ts) 阅读实现。

## 使用边界

仅供受信任的单用户使用。持有令牌的人可以执行终端命令、启动 MCP 和修改文件。计划模式约束模型工具，人工终端与被批准的命令拥有服务进程的系统权限。不要直接暴露到公网或挂载整个用户目录。引用文件和历史会把内容发送给当前模型，显示遮盖不会改变原始数据。
