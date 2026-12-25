# Pi DSH Web

基于 **Pi Agent Core + Pi AI + TypeScript** 的单用户编程工作台。浏览器中可以与模型对话、批准工具调用、编辑工作区文件、使用终端、运行自动化任务。服务由 Node.js 直接启动，无需安装 DeepSeek Harness、Electron 或 DSH CLI。

以 [DeepSeek Harness Web 源码版本 e018ed8](https://github.com/deepseek-ai/deepseek-harness/tree/e018ed8b99eca2bef24dcd5299146e4e9ab002c4) 为功能对照。当前是独立实现，仍有功能差异，见下文。

**[在线阅读中文手册](docs/README.md)** · [逐项功能对照](FEATURES.md) · [下载离线导读](https://github.com/baozibz/pi-dsh-web/raw/refs/heads/main/docs/guide.zip) · [导读源文件](guide.json) · [浏览器自测](test/browser.ts)

![Pi 工作台首页](assets/home.png)

## 本地启动

准备 Node.js 24.9 或更高版本、npm、Git。默认模型使用 Ollama 的 OpenAI 兼容接口。先用 `ollama list` 确认本机已有模型。未安装默认模型时可以运行 `ollama pull qwen2.5:7b`。若服务未运行，在另一个终端执行 `ollama serve`。

```sh
gh repo clone baozibz/pi-dsh-web
cd pi-dsh-web
npm ci
npm start
```

`npm start` 会先运行类型检查并打包前端。打开终端打印的完整地址。未设置固定令牌时，地址中包含一次启动期间有效的登录令牌，请勿分享。默认地址为 `http://127.0.0.1:8787`。

1. 通过右上角面板，在默认工作区创建 `note.txt`，输入随机编号并保存。
2. 发送「用 read 工具读取 note.txt，原样返回里面的编号」。
3. 展开工具结果核对编号，切换到轨迹查看参数与返回值，再刷新页面检查历史。

![本机 Qwen3 使用 Pi 工具读取随机编号的浏览器实测](assets/chat.png)

## 接入模型

### 使用已登录的 Codex

在本机 Codex 已登录 ChatGPT 的情况下，可在根目录 `.env` 中配置 `PI_CODEX_MODEL=gpt-6.3-astra`。该 ID 是本次测试使用的模型，具体取决于当前账号和 Pi 模型目录。重启后新建会话，在输入框右下角确认所选模型。旧会话沿用原模型。详见 [Codex 登录与连接排查](docs/README.md#codex)。

服务通过 Pi 的 Codex Responses 提供方访问固定的官方端点。它读取当前操作系统用户的 Codex 登录，密钥不会放进项目数据库或返回浏览器。登录和续期仍由 Codex 负责。使用云端模型时，提交的内容和工具结果会发给相应服务。

### 使用本地模型或兼容 API

复制 [.env.example](.env.example) 为 `.env`，按需填入下列变量。已有系统环境变量优先。也可在左下角「更多 → 模型与密钥」添加模型并测试连接。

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

## 功能范围

[核心功能核查](CORE-AUDIT.md)逐项列出上游源码、Pi 实现、实测证据和剩余差异。当前仍未完全复刻 DSH Web。

| 模块 | 当前可用功能 |
| --- | --- |
| 会话 | 流式输出、思考与工具轨迹、停止、排队、插入、搜索、置顶、归档、分支、回退、重试、压缩、导出 Markdown |
| 工作区 | 新建目录、文件搜索、读写、图片、文档预览、按回合比对 Git 状态、查看差异、模型修改撤销、交付文件 |
| Agent | 五套预设、计划预览与执行、权限确认、目标续跑、团队任务依赖、待办、角色、异步只读委派、等待与回传、顺序工作流 |
| 扩展 | 本地指令和技能、内置发现目录、MCP stdio 服务配置和探测、可选网页搜索 |
| 自动化 | 单次、按分钟、Cron 或 RRULE。支持投递到已有会话、首次新建后复用、每次新建，保留最近 50 条运行记录 |
| 后台任务 | 按会话查看、增量读取、等待、前台超时转后台、停止和完成通知。刷新保留，重启服务后丢失任务记录 |
| 工具面板 | 多终端、Shell 选择、重连、跨标签页接管输入、会话活动、后台任务实时输出、文件、变更、大纲和受限网页查看 |
| 设置 | 主题、模型、上下文、系统指令、步骤上限、命令超时、网页工具、用量、快捷键录制和设备撤销 |

与原版的主要差异包括官方账号登录与云同步、远程设备桥接、官方插件市场和 Cordis 插件兼容、桌面原生浏览器及 Office 高保真渲染。Office 预览提取正文或单元格。导入仅恢复导出记录中当前分支的问答文本。工作流按顺序执行只读子会话。未实现完整的 DSH 事件日志、沙盒和所有插件协议。

## 中文实现导读

| 阅读环境 | 入口 |
| --- | --- |
| GitHub 和本地编辑器 | [完整中文手册](docs/README.md)，可直接阅读，无需运行脚本 |
| 运行中的工作台 | 登录后点「更多 → 使用文档」，默认地址为 [本机导读](http://127.0.0.1:8787/docs/) |
| 无网络环境 | 从本地直接打开 `docs/index.html`，或解压 [guide.zip](docs/guide.zip) 后双击其中的 `index.html` |

若预览器显示空白，优先使用 [Markdown 正文](docs/README.md#docs)。章节、示例和源码定位都在其中。GitHub 源码链接需要网络和私有仓库访问权限。

导读由 [repo-guide](https://github.com/baozibz/repo-guide) 生成，包含 18 章、108 处源码定位。版本固定在 [8fae72f](https://github.com/baozibz/pi-dsh-web/commit/8fae72f5fa33e70906b1fa54c13c63d8710b7e8a)。[功能对照表](FEATURES.md) 另列上游 Web 配置的 145 个 ID，区分实际适配、替换、部分实现和未提供的能力。这些 ID 包含基础组件、覆盖行和禁用行。

| 目的 | 导读章节 |
| --- | --- |
| 快速运行、登录和 [Codex 配置](docs/README.md#codex) | 第 1–4 章 |
| 查阅 [HTTP 示例](docs/README.md#http)、Pi 事件、预设、审批和文件 | 第 5–9 章 |
| 理解历史、团队工作流、终端、任务和 MCP | 第 10–14 章 |
| 验证模型、查看容器模板、[排查空白页](docs/README.md#docs) 和核对差异 | 第 15–18 章 |

使用已安装的 repo-guide 更新文档时，先修改根目录 `guide.json` 中的版本和引用，然后在项目根目录运行以下命令。示例采用 Codex 默认技能目录。

```powershell
$builder = "$HOME/.codex/skills/repo-guide/scripts/build.py"
python -X utf8 $builder guide.json . docs --check
python -X utf8 $builder guide.json . docs
npm run docs:markdown
npm run docs:check
npm run verify-docs
```

## 测试与源码

```sh
npm run check
npm test
npm run real
npm run smoke
npm run verify-write
npm run verify-jobs
# 已启用 PI_CODEX_MODEL 时可执行
npm run verify-codex
npm run verify-codex-job
```

- `npm test` 使用临时目录和本机模型夹具，覆盖审批、文件冲突、停止、会话、自动化、MCP、工作流和进程重启。
- `npm run real` 实际调用本机 Ollama，默认使用 `qwen2.5:7b`，核对工具读取值和最终回答。
- `npm run verify-write` 用 Edge 和本机 Qwen3 实测写入审批。脚本比对随机文本的完整差异，确认审批前文件不存在、批准后内容一致、撤销后文件消失。
- `npm run verify-jobs` 用 Edge 检查会话隔离、输出、退出码、停止和刷新。`npm run verify-codex-job` 让 Codex 发起后台读取，用 `job_output` 取回随机值并验证任务 ID。测试只放行一次指定的文件读取命令。
- `npm run smoke` 使用本机 Edge 与 `qwen3:8b` 验证 Web、终端和刷新恢复。可用 `TEST_MODEL` 指定已安装模型，通过 `BROWSER_CHANNEL` 选择浏览器。截图保存在忽略提交的 `test-results/`。

本次在 Windows 和 Node.js 24.22 上通过 30 项测试。Codex `gpt-6.3-astra` 通过真实读取与结果核对。独立调用 `qwen2.5:7b` 和 `qwen3:8b`，两者都调用 read 并返回本轮文件中的随机值。Edge 还验证了快捷键冲突、侧栏调整、后台输出刷新、双标签页输入接管、DOCX 预览、回复另存、轨迹搜索、团队任务和 390 像素视口。曾有一次 Qwen2.5 调用得到空文本，已补充读取范围校验和显式零参数测试，复测通过。模型行为仍可能变化。

从 [Web 客户端](web/app.ts)、[HTTP 与事件服务](server/main.ts)、[Agent 循环和工具](server/engine.ts)、[模型适配](server/models.ts)、[文件与存储](server/store.ts)、[终端和 MCP](server/process.ts)、[后台任务](server/jobs.ts)、[日历规则](server/schedule.ts) 和 [子会话](server/agents.ts) 阅读实现。

## 使用边界

仅供受信任的单用户使用。持有令牌的人可以执行终端命令、启动 MCP 和修改文件。计划模式约束模型工具，人工终端与被批准的命令拥有服务进程的系统权限。不要直接暴露到公网或挂载整个用户目录。引用文件和历史会把内容发送给当前模型，显示遮盖不会改变原始数据。
