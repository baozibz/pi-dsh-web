# Pi DSH Web

基于 **Pi Agent Core + Pi AI + TypeScript** 的单用户编程工作台。浏览器中可以与模型对话、批准工具调用、编辑工作区文件、使用终端、运行自动化任务。服务由 Node.js 直接启动，无需安装 DeepSeek Harness、Electron 或 DSH CLI。

以 [DeepSeek Harness Web 源码版本 e018ed8](https://github.com/deepseek-ai/deepseek-harness/tree/e018ed8b99eca2bef24dcd5299146e4e9ab002c4) 为功能对照。当前是独立实现，仍有功能差异，见下文。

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

## 接入模型

复制 [.env.example](.env.example) 为 `.env`，按需填入下列变量。已有系统环境变量优先。也可在左下角「更多 → 模型与密钥」添加模型并测试连接。

| 变量 | 用途 |
| --- | --- |
| `PI_BASE_URL` | OpenAI Chat Completions 根地址，本地默认 `http://127.0.0.1:11434/v1` |
| `PI_MODELS` | 模型 ID，多个以逗号分隔，例如 `qwen3:8b,qwen2.5:7b` |
| `PI_API_KEY` | 上述兼容服务的密钥。Ollama 本地默认无需提供 |
| `DEEPSEEK_API_KEY` | 初次初始化时额外载入 Pi 内置 DeepSeek 模型目录 |
| `PI_SEARCH_URL` | 可选的 SearXNG 搜索端点，需支持 JSON 输出 |
| `PI_WORKSPACE` | 本地允许选择的文件树根，默认 `.workspace` |
| `PI_DATA` | SQLite 数据目录，默认 `.data`，必须位于工作区外 |
| `PI_TOKEN` | 固定访问令牌，至少 16 字符。留空时仅允许本机监听 |
| `PORT` | 默认 8787 |

环境中的模型列表用于首次创建数据库。后续修改模型地址和 ID 请使用设置页面。环境凭据随服务进程读取。通过页面手工录入的密钥明文保存在本机数据库，优先使用环境变量。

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

| 模块 | 当前可用功能 |
| --- | --- |
| 会话 | 流式输出、思考与工具轨迹、停止、排队、插入、搜索、置顶、归档、分支、回退、重试、压缩、导出 Markdown |
| 工作区 | 新建目录、文件搜索、读写、图片、文档预览、Git 状态与差异、模型修改撤销、交付文件 |
| Agent | 标准与计划模式、权限确认、目标、待办、角色、子会话委派、顺序工作流 |
| 扩展 | 本地指令和技能、内置发现目录、MCP stdio 服务配置和探测、可选网页搜索 |
| 自动化 | 单次、按分钟或 Cron，支持立即运行、暂停、编辑和查看执行会话 |
| 工具面板 | 交互终端、后台任务、文件、变更、大纲、受限网页查看 |
| 设置 | 主题、模型、上下文、系统指令、步骤上限、命令超时、用量和快捷键 |

与原版的主要差异包括官方账号登录与云同步、远程设备桥接、官方插件市场和 Cordis 插件兼容、桌面原生浏览器及 Office 高保真渲染。Office 预览提取正文或单元格。导入仅恢复导出记录中当前分支的问答文本。工作流按顺序执行只读子会话。未实现完整的 DSH 事件日志、沙盒和所有插件协议。

## 测试与源码

```sh
npm run check
npm test
npm run real
npm run smoke
```

- `npm test` 使用临时目录和本机模型夹具，覆盖审批、文件冲突、停止、会话、自动化、MCP、工作流和进程重启。
- `npm run real` 实际调用本机 Ollama，默认使用 `qwen2.5:7b`，核对工具读取值和最终回答。
- `npm run smoke` 使用本机 Edge 与 `qwen3:8b` 验证 Web、终端和刷新恢复。可用 `TEST_MODEL` 指定已安装模型，通过 `BROWSER_CHANNEL` 选择浏览器。截图保存在忽略提交的 `test-results/`。

从 [Web 客户端](web/app.ts)、[HTTP 与事件服务](server/main.ts)、[Agent 循环和工具](server/engine.ts)、[模型适配](server/models.ts)、[文件与存储](server/store.ts)、[进程和 MCP](server/process.ts) 阅读实现。

## 使用边界

仅供受信任的单用户使用。持有令牌的人可以执行终端命令、启动 MCP 和修改文件。计划模式约束模型工具，人工终端与被批准的命令拥有服务进程的系统权限。不要直接暴露到公网或挂载整个用户目录。引用文件和历史会把内容发送给当前模型，显示遮盖不会改变原始数据。
