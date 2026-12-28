# Web 功能和源码对照

基准为 DeepSeek Harness [e018ed8 的 Web 配置](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml)。逐行列出 145 个配置 ID，含 121 个装配行。点击左栏可定位上游源码，点击右栏进入本仓库。这里记录的是源码对照结果，自动化可复验范围见 [接口测试](test/app.test.ts)、[浏览器测试](test/browser.ts)、[真实读取](test/real.ts) 和 [真实写入及撤销](test/real-write.ts)。

- **适配**表示在 Pi 里提供了相应用户操作，参数、存储或协议有差异。
- **部分**明确指出行为范围或缺口。**替换**表示底层技术或品牌不同。**未提供**表示没有对应实现。
- ¹ **关闭**表示在 Web 主补丁中禁用。部分能力由后续预设重新启用。**覆盖**为对原配置的重写。装配行包含服务、开发环境和界面组件，无法据此推算功能完成率。此清单没有逐条覆盖上游基础配置、平台原生模块、云后端或第三方扩展。

[核心功能核查](CORE-AUDIT.md)另列运行时行为和证据，涵盖后台命令、日历调度、异步委派及仍缺少的工具。

[本地插件开发手册](docs/README.md#extensions)说明如何新增和停用插件。下表按内置工具组默认开启时的行为对照。

## 预设及工具

| 上游预设 | 对应 Pi 预设 | 实现及差异 |
| --- | --- | --- |
| [standard](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/standard.patch.yml) | 标准模式 | Pi 原生工具调用。工作区操作、命令、任务、子会话、MCP 与本地目录。 |
| [chat](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/chat.patch.yml) | 对话模式 | 仅暴露用户允许的网页工具。跳过隐式工作区指令，可由用户显式附加文件。 |
| [minimal](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/minimal.patch.yml) | 精简模式 | 读写、编辑和平台命令。模型命令使用单独的进程，交互终端可持续使用。 |
| [ptc](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/ptc.patch.yml) | 批量工具模式 | 额外提供有序的 `batch_read`，每次最多十项 read、glob 或 grep。未实现通用 PTC 程序执行环境。 |
| [cordis](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/cordis.patch.yml) | 扩展开发模式 | 额外提供 `create_extension`。审批后创建停用状态的文本扩展，无 Cordis 插件二进制或脚本兼容。 |

预设选项在 [shared/catalog.ts](shared/catalog.ts) 定义，服务端在 [buildTools](server/tools/index.ts) 按预设、计划模式、会话权限和父子关系决定实际工具。网络访问受独立配置与审批限制。模型使用本地插件安装工具时需要确认。

## Web 补丁逐项对照

| 上游 ID | 配置 | 状态 | 本仓库行为 |
| --- | --- | --- | --- |
| [`system-prompt`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L17) | 覆盖 | 适配 | Pi 系统提示、工作区 AGENTS.md 与用户指令组合。 [实现](server/context.ts) |
| [`session-query-sqlite`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L27) | 覆盖 | 适配 | SQLite 存储与检索消息。未使用 DSH 的按需索引。 [实现](server/store.ts) |
| [`typert-loader`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L32) | 覆盖 | 未提供 | 没有 Typert、动态脚本域、热重载和开发者注入。  |
| [`desktop-product-telemetry`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L41) | 装配 | 未提供 | 不采集产品遥测和使用分析。  |
| [`product-analytics`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L53) | 装配 | 未提供 | 不采集产品遥测和使用分析。  |
| [`subagent-model-selection-settings`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L63) | 装配 | 适配 | 异步只读子会话、上下文复制、模型选择、按名续聊与等待。限直属一层。 [实现](server/agents.ts) |
| [`message-feedback`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L66) | 装配 | 适配 | 单条回复评价和会话反馈保存在本机。 [实现](web/app.ts) |
| [`session-log-download`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L72) | 装配 | 部分 | 下载 Pi 会话快照和事件，不包含 DSH 全量诊断日志。 [实现](web/app.ts) |
| [`open-in-app`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L78) | 装配 | 未提供 | 不启动宿主机默认应用或调用系统目录选择窗口。  |
| [`ui-file-actions`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L85) | 装配 | 部分 | 会话、工作区、文件支持快捷菜单。未覆盖全部原版右键区域。 [实现](web/app.ts) |
| [`ui-context-menu`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L87) | 装配 | 部分 | 会话、工作区、文件支持快捷菜单。未覆盖全部原版右键区域。 [实现](web/app.ts) |
| [`ui-open-in-app`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L89) | 装配 | 未提供 | 不启动宿主机默认应用或调用系统目录选择窗口。  |
| [`shared-texture`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L94) | 装配 | 未提供 | 无原生共享纹理桥。  |
| [`workspace`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L97) | 装配 | 适配 | 以服务指定根目录为边界，保存工作区并通过 HTTP 读写。 [实现](server/store.ts) |
| [`session-reference`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L100) | 装配 | 适配 | @ 引用同一工作区的会话、文件和图片。内容有长度限制。 [实现](web/app.ts) |
| [`file-reference-local`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L103) | 装配 | 适配 | @ 引用同一工作区的会话、文件和图片。内容有长度限制。 [实现](web/app.ts) |
| [`session-stats`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L108) | 装配 | 部分 | 展示会话用量、用户消息大纲和活动。用量统计按会话当前模型归类。 [实现](web/app.ts) |
| [`session-turn-outline`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L113) | 装配 | 部分 | 展示会话用量、用户消息大纲和活动。用量统计按会话当前模型归类。 [实现](web/app.ts) |
| [`directory-picker`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L121) | 装配 | 适配 | 在添加工作区对话框里浏览服务端目录。 [实现](web/app.ts) |
| [`plugin-inventory`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L125) | 装配 | 部分 | 维护本地目录与安装清单，支持文本扩展与 MCP，不连接官方市场。 [实现](shared/catalog.ts) |
| [`session-controller`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L129) | 装配 | 适配 | 新建、检索、分支、回退、压缩、运行和停止使用本地 HTTP 接口。 [实现](server/api/sessions.ts) |
| [`tool-session-control`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L134) | 装配 | 部分 | 模型能继续直属子会话，缺少通用的 session_send_message。 [实现](server/agents.ts) |
| [`job-controller`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L140) | 装配 | 部分 | 按会话隔离、超时转后台、等待、增量读取、取消和完成通知。输出保留和通知时机有差异。 [实现](server/jobs.ts) |
| [`terminal-controller`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L144) | 装配 | 部分 | 真实 PTY，支持多终端、命名、重新连接和标签页接管。未实现 Agent 接管与原生沙箱。 [实现](server/process.ts) |
| [`workspace-files`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L146) | 装配 | 适配 | 以服务指定根目录为边界，保存工作区并通过 HTTP 读写。 [实现](server/store.ts) |
| [`schedule`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L153) | 装配 | 适配 | 单次、间隔、Cron 和常用 RRULE，支持三种投递目标、忙时等待和最近 50 条记录。 [时间计算](server/schedule.ts) · [投递](server/automation.ts) |
| [`ui-settings-account`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L158) | 装配 | 未提供 | 未连接官方登录、通知、账号凭据与设备中继服务。  |
| [`ui-account-notifications`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L161) | 装配 | 未提供 | 未连接官方登录、通知、账号凭据与设备中继服务。  |
| [`settings-controller`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L164) | 装配 | 适配 | 数据库保存全局设置，Web 端编辑主题、步骤和模型。 [实现](server/api/settings.ts) |
| [`mcp-manager`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L171) | 装配 | 部分 | MCP 支持 stdio 的握手、工具发现和调用，未接入账号服务与所有传输协议。 [实现](server/process.ts) |
| [`mcp-account`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L177) | 装配 | 未提供 | 未连接官方登录、通知、账号凭据与设备中继服务。  |
| [`workspace-controller`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L181) | 装配 | 适配 | 以服务指定根目录为边界，保存工作区并通过 HTTP 读写。 [实现](server/store.ts) |
| [`cordis-host-runner`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L186) | 装配 | 替换 | [Node Worker](server/extension-runtime.ts) 启动本地 TypeScript 插件，支持重载与停止，不兼容 Cordis 宿主 API。 |
| [`web-startup`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L191) | 装配 | 替换 | Cordis 服务、远程调用和启动装配改为 Node HTTP、SSE、WebSocket 和静态资源。 [实现](server/main.ts) |
| [`webserver`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L202) | 装配 | 替换 | Cordis 服务、远程调用和启动装配改为 Node HTTP、SSE、WebSocket 和静态资源。 [实现](server/main.ts) |
| [`web-runtime`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L219) | 装配 | 替换 | Cordis 服务、远程调用和启动装配改为 Node HTTP、SSE、WebSocket 和静态资源。 [实现](server/main.ts) |
| [`harness-dev-context`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L233) | 装配 | 未提供 | 没有 Typert、动态脚本域、热重载和开发者注入。  |
| [`client-hmr`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L241) | 装配 | 未提供 | 没有 Typert、动态脚本域、热重载和开发者注入。  |
| [`modules`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L250) | 装配 | 替换 | Cordis 服务、远程调用和启动装配改为 Node HTTP、SSE、WebSocket 和静态资源。 [实现](server/main.ts) |
| [`script-realm`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L255) | 装配 | 未提供 | 没有 Typert、动态脚本域、热重载和开发者注入。  |
| [`script-realm-iframe`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L258) | 装配 | 未提供 | 没有 Typert、动态脚本域、热重载和开发者注入。  |
| [`connection`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L265) | 装配 | 替换 | Cordis 服务、远程调用和启动装配改为 Node HTTP、SSE、WebSocket 和静态资源。 [实现](server/main.ts) |
| [`authentication-token`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L274) | 装配 | 适配 | 启动令牌兑换 HttpOnly Cookie，登录设备可查看和撤销。 [实现](server/devices.ts) |
| [`file-upload`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L279) | 装配 | 适配 | 文本、图片和 Office 正文通过选择、拖拽或粘贴进入提示。 [实现](web/app.ts) |
| [`api-remotes`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L282) | 装配 | 替换 | Cordis 服务、远程调用和启动装配改为 Node HTTP、SSE、WebSocket 和静态资源。 [实现](server/api/index.ts) |
| [`cordis-client-runner`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L285) | 装配 | 替换 | [网页](web/app.ts)渲染声明式快捷指令，未执行任意第三方网页脚本。 |
| [`ui-theme`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L288) | 装配 | 适配 | 主题、导航、可调整宽度的左右侧栏与窄屏折叠通过 CSS 和浏览器状态实现。 [实现](web/styles.css) |
| [`locale`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L291) | 装配 | 部分 | 主要使用简体中文，无多语言包切换。 [实现](web/app.ts) |
| [`shortcuts`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L294) | 装配 | 部分 | 九项操作支持录制、冲突提示、解绑和恢复默认。发送与换行仍是固定按键。 [实现](web/keyboard.ts) |
| [`ui-shortcuts`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L297) | 装配 | 部分 | 九项操作支持录制、冲突提示、解绑和恢复默认。发送与换行仍是固定按键。 [实现](web/keyboard.ts) |
| [`ui-layout`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L300) | 装配 | 适配 | 主题、导航、可调整宽度的左右侧栏与窄屏折叠通过 CSS 和浏览器状态实现。 [实现](web/styles.css) |
| [`ui-responsive`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L304) | 装配 | 适配 | 主题、导航、可调整宽度的左右侧栏与窄屏折叠通过 CSS 和浏览器状态实现。 [实现](web/styles.css) |
| [`ui-react`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L310) | 装配 | 替换 | 界面使用 TypeScript DOM 和事件代理，未采用 React 插槽或 DockKit。 [实现](web/app.ts) |
| [`ui-slots`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L313) | 装配 | 替换 | 界面使用 TypeScript DOM 和事件代理，未采用 React 插槽或 DockKit。 [实现](web/app.ts) |
| [`ui-primitives`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L316) | 装配 | 替换 | 界面使用 TypeScript DOM 和事件代理，未采用 React 插槽或 DockKit。 [实现](web/app.ts) |
| [`ui-dockkit`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L319) | 装配 | 替换 | 界面使用 TypeScript DOM 和事件代理，未采用 React 插槽或 DockKit。 [实现](web/app.ts) |
| [`ui-renderer`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L322) | 装配 | 替换 | 界面使用 TypeScript DOM 和事件代理，未采用 React 插槽或 DockKit。 [实现](web/app.ts) |
| [`ui-session`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L325) | 装配 | 适配 | 新建、检索、分支、回退、压缩、运行和停止使用本地 HTTP 接口。 [实现](server/api/sessions.ts) |
| [`ui-session-status`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L330) | 装配 | 适配 | 新建、检索、分支、回退、压缩、运行和停止使用本地 HTTP 接口。 [实现](server/api/sessions.ts) |
| [`resources`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L334) | 装配 | 替换 | Cordis 服务、远程调用和启动装配改为 Node HTTP、SSE、WebSocket 和静态资源。 [实现](server/main.ts) |
| [`ui-sidebar`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L337) | 装配 | 适配 | 主题、导航、可调整宽度的左右侧栏与窄屏折叠通过 CSS 和浏览器状态实现。 [实现](web/styles.css) |
| [`ui-sidebar-right`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L341) | 装配 | 适配 | 主题、导航、可调整宽度的左右侧栏与窄屏折叠通过 CSS 和浏览器状态实现。 [实现](web/styles.css) |
| [`office-kit`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L345) | 装配 | 部分 | OOXML 提取 DOCX、XLSX、PPTX 正文与单元格。PDF 由浏览器预览。 [实现](web/preview.ts) |
| [`workspace-dependencies`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L355) | 装配 | 未提供 | 未自动部署 Office 软件、专用技能和项目依赖解析环境。  |
| [`skill-office`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L362) | 装配 | 未提供 | 未自动部署 Office 软件、专用技能和项目依赖解析环境。  |
| [`ui-code-viewer`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L369) | 装配 | 部分 | 可编辑文本、预览 Markdown 和 HTML，未复现完整 IDE 代码查看器。 [实现](web/app.ts) |
| [`ui-sidebar-documentpreview`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L374) | 装配 | 部分 | OOXML 提取 DOCX、XLSX、PPTX 正文与单元格。PDF 由浏览器预览。 [实现](web/preview.ts) |
| [`ui-sidebar-browser`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L378) | 装配 | 部分 | HTTPS 沙盒 iframe，仅能打开允许嵌入的网页。 [实现](web/app.ts) |
| [`ui-sidebar-terminal`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L382) | 装配 | 部分 | 真实 PTY，支持多终端、命名、重新连接和标签页接管。未实现 Agent 接管与原生沙箱。 [实现](server/process.ts) |
| [`ui-sidebar-files`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L385) | 装配 | 部分 | 可编辑文本、预览 Markdown 和 HTML，未复现完整 IDE 代码查看器。 [实现](web/app.ts) |
| [`ui-settings`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L388) | 装配 | 适配 | 数据库保存全局设置，Web 端编辑主题、步骤和模型。 [实现](server/api/settings.ts) |
| [`ui-settings-general`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L391) | 装配 | 适配 | 数据库保存全局设置，Web 端编辑主题、步骤和模型。 [实现](server/api/settings.ts) |
| [`device-hub`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L394) | 装配 | 适配 | 启动令牌兑换 HttpOnly Cookie，登录设备可查看和撤销。 [实现](server/devices.ts) |
| [`ui-device-info`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L397) | 装配 | 适配 | 启动令牌兑换 HttpOnly Cookie，登录设备可查看和撤销。 [实现](server/devices.ts) |
| [`remote-connection`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L400) | 装配 | 未提供 | 未连接官方登录、通知、账号凭据与设备中继服务。  |
| [`ui-settings-models`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L403) | 装配 | 适配 | Pi 模型配置、密钥来源、上下文限制、视觉与思考参数和测试连接。另支持 [本机 Codex 登录](server/codex.ts)。 [实现](server/models.ts) |
| [`ui-plugin-manager`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L409) | 装配 | 部分 | [插件管理页](web/app.ts)支持扫描、配置、按模式启停和热重载，未连接官方市场。 |
| [`ui-connector-account`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L414) | 装配 | 未提供 | 未连接官方登录、通知、账号凭据与设备中继服务。  |
| [`ui-conversation`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L417) | 装配 | 适配 | 流式聊天、引用消息、模型工具调用、审批和回答提问。 [实现](web/app.ts) |
| [`ui-approval`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L420) | 装配 | 适配 | 流式聊天、引用消息、模型工具调用、审批和回答提问。 [实现](web/app.ts) |
| [`message-quotes`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L423) | 装配 | 适配 | 流式聊天、引用消息、模型工具调用、审批和回答提问。 [实现](web/app.ts) |
| [`ui-chat`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L426) | 装配 | 适配 | 流式聊天、引用消息、模型工具调用、审批和回答提问。 [实现](web/app.ts) |
| [`ui-brand-official`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L430) | 装配 | 替换 | 沿用工作台布局，使用独立 Pi 标识。 [实现](web/pi.svg) |
| [`ui-attachment`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L433) | 装配 | 适配 | 文本、图片和 Office 正文通过选择、拖拽或粘贴进入提示。 [实现](web/app.ts) |
| [`ui-file-drag`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L436) | 装配 | 适配 | 文本、图片和 Office 正文通过选择、拖拽或粘贴进入提示。 [实现](web/app.ts) |
| [`ui-tool`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L440) | 装配 | 适配 | 流式聊天、引用消息、模型工具调用、审批和回答提问。 [实现](web/app.ts) |
| [`ui-cordis`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L443) | 装配 | 部分 | [侧栏与指令](web/app.ts)支持本地插件贡献快捷按钮和斜杠指令，未兼容 Cordis 界面组件。 |
| [`deliverable-file-references`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L446) | 装配 | 部分 | present 交付预览与下载，写入记录和 Git 状态。[比较回合前后的 Git 状态](server/worktree.ts)，限定仓库根目录和最近一次运行。 [实现](web/app.ts) |
| [`ui-deliverables`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L452) | 装配 | 部分 | present 交付预览与下载，写入记录和 Git 状态。[比较回合前后的 Git 状态](server/worktree.ts)，限定仓库根目录和最近一次运行。 [实现](web/app.ts) |
| [`workspace-changes`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L457) | 装配 | 部分 | present 交付预览与下载，写入记录和 Git 状态。[比较回合前后的 Git 状态](server/worktree.ts)，限定仓库根目录和最近一次运行。 [实现](web/app.ts) |
| [`action-cards`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L463) | 装配 | 部分 | 按回复关键词或长度提示安装本地插件、另存页面。可关闭，未接官方个性化服务。 [实现](web/app.ts) |
| [`client-ui-action-cards`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L465) | 装配 | 部分 | 按回复关键词或长度提示安装本地插件、另存页面。可关闭，未接官方个性化服务。 [实现](web/app.ts) |
| [`creation-recommendations`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L467) | 装配 | 部分 | 按回复关键词或长度提示安装本地插件、另存页面。可关闭，未接官方个性化服务。 [实现](web/app.ts) |
| [`client-ui-creation-recommendations`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L469) | 装配 | 部分 | 按回复关键词或长度提示安装本地插件、另存页面。可关闭，未接官方个性化服务。 [实现](web/app.ts) |
| [`plugin-recommendations`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L471) | 装配 | 部分 | 按回复关键词或长度提示安装本地插件、另存页面。可关闭，未接官方个性化服务。 [实现](web/app.ts) |
| [`client-ui-plugin-recommendations`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L473) | 装配 | 部分 | 按回复关键词或长度提示安装本地插件、另存页面。可关闭，未接官方个性化服务。 [实现](web/app.ts) |
| [`ui-workspace`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L477) | 装配 | 适配 | 以服务指定根目录为边界，保存工作区并通过 HTTP 读写。 [实现](server/store.ts) |
| [`ui-directory-picker-browse`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L483) | 装配 | 适配 | 在添加工作区对话框里浏览服务端目录。 [实现](web/app.ts) |
| [`ui-directory-picker-native`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L485) | 装配 | 未提供 | 不启动宿主机默认应用或调用系统目录选择窗口。  |
| [`ui-input-trigger`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L490) | 装配 | 适配 | 输入 / 或 @ 触发指令、已启用技能和引用列表。命令集见 commands。 [实现](web/app.ts) |
| [`ui-commands`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L493) | 装配 | 适配 | 输入 / 或 @ 触发指令、已启用技能和引用列表。命令集见 commands。 [实现](web/app.ts) |
| [`ui-skill`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L496) | 装配 | 适配 | 输入 / 或 @ 触发指令、已启用技能和引用列表。命令集见 commands。 [实现](web/app.ts) |
| [`ui-agent-team`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L499) | 装配 | 部分 | 四个团队工具支持多项前置、认领与改派、版本检查、范围提示和删除记录。会话侧栏同步进度。成员限直属只读子会话，使用 SQLite 快照。 [使用与实现](docs/README.md#team) · [源码](server/team.ts) |
| [`ui-subagent`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L502) | 装配 | 适配 | 异步只读子会话、上下文复制、模型选择、按名续聊与等待。限直属一层。 [实现](server/agents.ts) |
| [`ui-reference`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L505) | 装配 | 适配 | @ 引用同一工作区的会话、文件和图片。内容有长度限制。 [实现](web/app.ts) |
| [`ui-secret-mask`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L510) | 装配 | 部分 | 可在显示部分常见凭据格式时遮盖，不改原始数据。 [实现](web/app.ts) |
| [`ui-jobs`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L515) | 装配 | 部分 | 按工作区和会话查看，支持增量续读、任务状态筛选、搜索输出、下载和停止。[面板](web/jobs.ts)使用批量 HTTP 接口，保留和通知规则与上游有差异。 |
| [`ui-schedule`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L520) | 装配 | 适配 | 单次、间隔、Cron 和常用 RRULE，支持三种投递目标、忙时等待和最近 50 条记录。 [时间计算](server/schedule.ts) · [投递](server/automation.ts) |
| [`ui-session-panel`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L525) | 装配 | 部分 | 展示会话用量、用户消息大纲和活动。用量统计按会话当前模型归类。 [实现](web/app.ts) |
| [`ui-goal`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L529) | 装配 | 适配 | 设定、暂停、恢复、清除目标，限制每次自动推进轮数。 [实现](server/engine.ts) |
| [`ui-message-feedback`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L535) | 装配 | 适配 | 单条回复评价和会话反馈保存在本机。 [实现](web/app.ts) |
| [`ui-model-selection`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L539) | 装配 | 适配 | Pi 模型配置、密钥来源、上下文限制、视觉与思考参数和测试连接。 [实现](server/models.ts) |
| [`ui-permission`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L542) | 装配 | 部分 | 按模式和权限裁剪模型工具，执行前确认。没有操作系统级沙箱。 [实现](server/tools/index.ts) |
| [`ui-agent-preset`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L547) | 装配 | 部分 | 五种 Pi 预设和自定义角色。批量工具和扩展开发只覆盖 PTC 与 Cordis 的部分用途。 [实现](shared/catalog.ts) |
| [`entry-customization`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L552) | 装配 | 部分 | 可将已启用的插件固定到侧栏。 [实现](web/app.ts) |
| [`ui-settings-session-log`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L555) | 装配 | 部分 | 下载 Pi 会话快照和事件，不包含 DSH 全量诊断日志。 [实现](web/app.ts) |
| [`deepseek-chat-import`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L562) | 装配 | 部分 | 导入 JSON 或 ZIP 当前分支的问答，不重放工具和附件。 [实现](server/import.ts) |
| [`ui-settings-shell`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L570) | 装配 | 适配 | 按秒设置前台等待与手动任务时限，按字符限制缓存。 [实现](server/jobs.ts) |
| [`ui-settings-agent-loop`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L573) | 装配 | 适配 | 数据库保存全局设置，Web 端编辑主题、步骤和模型。 [实现](server/api/settings.ts) |
| [`ui-settings-subagent`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L576) | 装配 | 适配 | 异步只读子会话、上下文复制、模型选择、按名续聊与等待。限直属一层。 [实现](server/agents.ts) |
| [`ui-settings-web-search`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L579) | 装配 | 部分 | SearXNG 搜索、限次、结果条数和本地网页正文提取。无官方账号检索。 [实现](server/builtins.ts) |
| [`ui-plan`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L583) | 装配 | 适配 | 只读规划、计划预览、保存与确认后切换到执行。 [实现](web/app.ts) |
| [`ui-user-questions`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L586) | 装配 | 适配 | 流式聊天、引用消息、模型工具调用、审批和回答提问。 [实现](web/app.ts) |
| [`ui-trajectory`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L589) | 装配 | 部分 | 按轮次检索、折叠和查看工具时长。没有完整的上游运行日志及子调用树。 [实现](web/app.ts) |
| [`tool-plugin-manager`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L609) | 关闭¹ | 部分 | [plugin_list 和 plugin_manager](server/tools/plugins.ts)支持查看清单、批准后启停插件，不安装远程组合包。 |
| [`tool-bash`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L612) | 关闭¹ | 部分 | 按会话隔离、超时转后台、等待、增量读取、取消和完成通知。输出保留和通知时机有差异。 [实现](server/jobs.ts) |
| [`tool-pwsh`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L615) | 关闭¹ | 部分 | 按会话隔离、超时转后台、等待、增量读取、取消和完成通知。输出保留和通知时机有差异。 [实现](server/jobs.ts) |
| [`tool-jobs`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L628) | 关闭¹ | 部分 | 按会话隔离、超时转后台、等待、增量读取、取消和完成通知。输出保留和通知时机有差异。 [实现](server/jobs.ts) |
| [`tool-fs`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L631) | 关闭¹ | 适配 | 内置读写、编辑、glob、grep，路径在工作区中解析。 [实现](server/tools/workspace.ts) |
| [`tool-fs-search`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L634) | 关闭¹ | 适配 | 内置读写、编辑、glob、grep，路径在工作区中解析。 [实现](server/tools/workspace.ts) |
| [`skill-filesystem`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L646) | 关闭¹ | 适配 | 通过工作区 SKILL.md 或已启用的技能向模型传入文本。 [实现](server/tools/workspace.ts) |
| [`tool-skill`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L649) | 关闭¹ | 适配 | 通过工作区 SKILL.md 或已启用的技能向模型传入文本。 [实现](server/tools/workspace.ts) |
| [`command-goal`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L655) | 关闭¹ | 适配 | 设定、暂停、恢复、清除目标，限制每次自动推进轮数。 [实现](server/engine.ts) |
| [`tool-goal`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L658) | 关闭¹ | 适配 | 设定、暂停、恢复、清除目标，限制每次自动推进轮数。 [实现](server/engine.ts) |
| [`plan-mode`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L661) | 关闭¹ | 适配 | 只读规划、计划预览、保存与确认后切换到执行。 [实现](web/app.ts) |
| [`compaction-basic`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L671) | 关闭¹ | 适配 | 手动请求摘要，保留数据库中的历史。 [实现](server/engine.ts) |
| [`command-compact`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L674) | 关闭¹ | 适配 | 手动请求摘要，保留数据库中的历史。 [实现](server/engine.ts) |
| [`tool-result-pruner`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L677) | 关闭¹ | 部分 | 限制工具返回的文本长度，未实现同等的历史结果裁剪器。 [实现](server/tool.ts) |
| [`tool-subagent-control`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L684) | 关闭¹ | 适配 | 异步只读子会话、上下文复制、模型选择、按名续聊与等待。限直属一层。 [实现](server/agents.ts) |
| [`tool-subagent`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L687) | 关闭¹ | 适配 | 异步只读子会话、上下文复制、模型选择、按名续聊与等待。限直属一层。 [实现](server/agents.ts) |
| [`tool-subagent-fork`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L690) | 关闭¹ | 适配 | 异步只读子会话、上下文复制、模型选择、按名续聊与等待。限直属一层。 [实现](server/agents.ts) |
| [`agent-instructions`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L693) | 关闭¹ | 适配 | Pi 系统提示、工作区 AGENTS.md 与用户指令组合。 [实现](server/context.ts) |
| [`tool-todo`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L696) | 关闭¹ | 适配 | 模型和用户可维护会话清单。 [实现](server/tools/index.ts) |
| [`tool-web`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L699) | 关闭¹ | 部分 | SearXNG 搜索、限次、结果条数和本地网页正文提取。无官方账号检索。 [实现](server/builtins.ts) |
| [`agent-preset-registry`](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/cordis.patch.yml#L705) | 覆盖 | 部分 | 五种 Pi 预设和自定义角色。批量工具和扩展开发只覆盖 PTC 与 Cordis 的部分用途。 [实现](shared/catalog.ts) |

## 重查方法

固定上游提交后，用以下指令核对 Web 补丁的 ID 和行号。变更预设时也需重查各预设清单，并验证工具名称实际进入模型请求。

```sh
git -C deepseek-harness grep -n -E '^(    )?- id: ' e018ed8b99eca2bef24dcd5299146e4e9ab002c4 -- packages/bundle/web-app/cordis.patch.yml
npm test
```
