# Pi DSH Web 架构图解

[六页 PDF 图册](docs/architecture.pdf) · [中文图解手册](docs/README.md) · [与上游逐项对照](FEATURES.md) · [回到项目](README.md)

工作台由一个 Node.js 服务协调。浏览器提交操作，Pi 组织模型对话，服务端把当前会话允许使用的工具交给 Pi。运行时无需安装 DeepSeek Harness。下图展示本仓库的实现，最后一张图依据 Docker 模板绘制。

| 想解决的问题 | 先看哪张图 | 用什么判断 |
| --- | --- | --- |
| 页面能打开，为什么还不能对话？ | [01 系统架构](#overview) | 静态页面、API 登录、模型连接是三个独立检查点 |
| 点击允许后，插件真的执行了吗？ | [02 调用时序](#sequence) | 核对工具消息里的参数、结果和错误标记 |
| 换了代码，为什么还是旧的快捷指令？ | [03 插件生命周期](#reload) | 区分磁盘版本、已保存配置和当前实例 |
| 模型结束回答后，命令是否仍在跑？ | [04 后台进程](#jobs) | 查所属会话里的任务状态和退出码 |
| 定时投递、委派与分配卡片有什么区别？ | [05 调度与委派](#delegation) | 查谁启动了会话，结果写到哪儿 |
| 重启或搬迁后可以恢复什么？ | [06 部署与存储](#storage) | 分开检查两个卷和进程内存 |

<a id="overview"></a>
## 01　系统从哪里接收请求？

![浏览器经 HTTP 和 SSE 连接 Node，Engine 调用模型与本轮工具，消息写入 SQLite，交互终端另走 WebSocket](assets/architecture/overview.svg)

从左向右看。网页从同一个服务下载静态资源，通过 HTTP 提交操作。登录后，浏览器另开一条服务端发送事件的连接（SSE），用于接收增量文字和状态变化。右边是服务端对模型的请求。两条连接可以分别中断。

| 连接 | 实际传输的内容 | 断开或失败时先查 |
| --- | --- | --- |
| 浏览器 → HTTP | `POST /api/prompt` 发送消息，`/api/state` 查快照，`/api/history` 查会话 | 401 先重新登录。健康检查成功仍需核对模型和会话 |
| Node → 浏览器 | `GET /api/events` 推送 delta、message、approval、finished 等事件 | 重连会重新读取状态和历史。只看到页面卡住时先别重复发送 |
| 浏览器 ↔ 终端 | `/api/terminals` 管理实例，WebSocket `/terminal` 传按键和回显 | 检查设备、工作区和当前持有写权限的标签页 |
| Pi ↔ 模型 | 系统提示、历史、工具定义、工具结果和模型回复 | 查模型来源、认证、端点和会话错误。文件工具返回的内容可能进入后续模型请求 |

图中的 Pi 是默认执行后端。输入框上方切到 **OpenCode** 后，[Engine.run](server/engine.ts) 将本轮工具和模型配置交给 [OpenCodeAgent](server/opencode.ts)。OpenCode CLI 通过 ACP 接收提示，经[本机桥接服务](server/opencode-bridge.ts)请求模型和分派工具。工作台保留原始历史、凭据、审批和后台进程。详见[从 read 请求到编号回显的时序图](OPENCODE.md#一次读取经过哪些进程)。

**从代码跟一次请求。** [网页输入与事件](web/app.ts) → [HTTP 路由与认证](server/main.ts) → [Engine.run](server/engine.ts) → [createAgent](server/models.ts)。终端的另一条路径在 [process.ts](server/process.ts)。更多细节见[启动与通信](docs/README.md#map)。

<a id="sequence"></a>
## 02　怎样核对一次插件调用？

![浏览器提交请求，模型发出统计工具调用，审批通过后 Worker 计算结果，模型再生成回复](assets/architecture/sequence.svg)

在普通主会话选标准模式，启用「文本统计」。输入 `/textstats.count` 并回车，补上 `Pi 统计`，检查草稿后再发送。下面按空闲会话、默认忽略空白、模型选择调用工具的情况说明。真实请求会产生模型用量。

1. **受理。** HTTP 返回 `accepted` 后，服务端继续执行。已有会话正在生成时，另走插入或排队路径。
2. **请求工具。** Pi 把本轮可用工具给模型。模型选择 `pi__textstats__count` 后，宿主把审批放进待处理表。SSE 的 approval 事件带会话 ID，网页随后取状态快照显示具体参数。
3. **确认。** 检查 text 是否正好是 `Pi 统计`。网页把审批 ID 发给 `/api/answer`。批准后服务端再次核对插件实例与模式。即使在完全权限下，外部代码插件的模型工具仍逐次审批。
4. **回执。** Worker 返回 4 个字符、2 个汉字、1 个非空行。Pi 把回执送回模型。每条完整消息先写 SQLite，再推送 message。整轮收尾发布 finished，页面再读会话历史。

拒绝、主动取消、等待审批超过 5 分钟，或者批准前插件被重载，都可能让这次工具请求失败。模型仍可能给出解释。诊断时先展开工具消息，单看最后一句回复无法证明执行成功。

[接口复现](docs/README.md#http) · [Pi 工具循环](docs/README.md#engine) · [审批与撤回测试](test/app.test.ts) · [真实模型验收](test/real-extension.ts)

<a id="reload"></a>
## 03　怎样安全地换掉一个插件？

![扫描、确认、启动新 Worker、保存并切换、保留旧实例的失败分支，以及重启时的版本检查](assets/architecture/reload.svg)

**选接入方式时先看代码在哪运行。** 角色、指令和技能适合传入文本。已有独立程序可用 MCP stdio。需要注册工具、提示词和网页快捷指令时，可以写本地 TypeScript 插件。要复用应用内部的任务管理和审批服务，可在 [builtins.ts](server/builtins.ts) 增加工具工厂。

| 状态 | 由谁持有 | 哪一步会变 |
| --- | --- | --- |
| 磁盘版本 | 数据目录下的 `extensions/<id>/` | 「重新扫描」读取清单和入口。不会执行新插件，也不会自动替换旧实例 |
| 选择与配置 | SQLite 的 extensions 记录 | 保存启用状态、适用模式、配置和已确认版本。运行中修改配置会尝试启动新实例 |
| 工具与回调 | 主进程保留注册说明，回调留在 Worker | 新实例就绪且保存成功后切换。加载失败时原实例和模式保留 |
| 网页与模型 | 侧栏、斜杠指令和当前轮工具表 | 网页刷新后可见。新一轮重新筛选。旧请求批准时还会复查实例 |

**可复验的失败路径。** 在隔离的测试数据目录里运行 `npm run plugin:new -- my-count`，扫描并启用示例。将副本的入口暂时换成 `throw Error("reload test")`，扫描并重载。预期卡片显示错误，原指令仍能使用。还原文件后重新扫描并重载。重启服务会丢失旧 Worker，所以应先修复再重启。

本地插件使用服务账号权限。Worker 可以独立回收，无法隔离不可信代码。摘要只覆盖清单和入口文件，依赖需要另行检查。新实例执行过的外部写入也无法靠切回旧实例撤销。

[插件开发指南](docs/README.md#extensions) · [接口定义](shared/extensions.ts) · [目录发现](server/extension-catalog.ts) · [实例切换](server/extensions.ts) · [运行与取消](server/extension-runtime.ts) · [生命周期测试](test/extensions.test.ts)

<a id="jobs"></a>
## 04　命令启动后，谁在等谁？

![模型命令从前台返回或进入后台，网页读取快照，模型增量读取，进程退出后尝试通知会话](assets/architecture/jobs.svg)

假设一个模型命令运行 45 秒，前台只等 10 秒，而且当前模式允许转后台。第 10 秒工具返回 `job_id` 和 `promoted: true`，同一个进程继续运行。此时再提交一遍命令可能重复写文件。应当带原 ID 查询状态。

- **看进度。** jobs 事件只通知工作区、会话和计数变化。面板通过 `/api/jobs` 读取快照，不影响模型已读到哪里。
- **取输出。** `job_output` 校验工作区、所属会话和任务 ID。它只推进实际返回的字符数。若 `more` 为真就继续读，若 `gap` 为真则较早的输出已被缓冲区丢弃。
- **等退出。** 等待读取超时会释放等待。终止命令需明确停止。模型后台任务自然退出时即使退出码非零，也可能产生通知。手工命令和被终止的命令不走同一路径。
- **查通知。** 主会话空闲、已正常结束、未归档、权限和模式符合条件，才可能自动开启后续一轮。连续自动唤醒最多三轮。任务状态和输出仍以任务记录为准。

[输出与等待示例](docs/README.md#terminal) · [Jobs](server/jobs.ts) · [会话唤醒](server/engine.ts) · [进程测试](test/jobs.test.ts)

<a id="delegation"></a>
## 05　定时任务和子会话都能启动一轮对话吗？

![左列是自动化的到期检查、目标选择和回执，右列是异步委派、子会话执行和报告，底部是共享任务板](assets/architecture/delegation.svg)

| 操作 | 什么会启动 | 怎样找结果 |
| --- | --- | --- |
| 自动化到期 | 定时器每 2 秒检查一次。绑定的会话忙时自动投递保留原到期时间，手动运行则提示忙 | 查目标会话和最近 50 条回执。执行抛错时还要看计划本身的 error |
| 发起异步委派 | 主会话立即获得成员名和子会话 ID。最多同时运行 6 个直属子会话，子会话使用计划模式 | `wait_agent` 可取报告。完成报告也可能触发主会话继续处理 |
| 顺序工作流 | 等当前步骤结束，再把结果交给下一步 | 查工作流中的各步输出与中断位置 |
| 分配团队卡片 | 更新根会话中的负责人、依赖和版本 | 只改负责人不会启动成员。需要通过委派或消息明确交给成员执行 |

自动化和自动唤醒都会将本轮非只读权限设为询问，原本只读的会话继续只读。该处理保留原会话的权限设置。子会话消息队列保存在内存中，服务重启后可查已保存历史，不能依靠原来的等待继续接收报告。

[三种投递目标](docs/README.md#automation) · [团队任务板](docs/README.md#team) · [日历规则](server/schedule.ts) · [直属子会话](server/agents.ts) · [共享任务](server/team.ts)

<a id="storage"></a>
## 06　刷新、重启和迁移分别保留什么？

![Compose 模板将服务映射到本机，内存状态随服务退出而丢失，数据卷保存数据库和插件，工作区卷保存项目文件](assets/architecture/storage.svg)

这张图依据 [Compose 模板](compose.yaml) 和 [Dockerfile](Dockerfile) 绘制。本次没有运行 Docker 构建或容器恢复测试。

| 场景 | 能保留什么 | 还要做什么 |
| --- | --- | --- |
| 刷新页面 | 同一服务的运行状态、任务和待审批请求 | 等浏览器重连并获取状态与会话历史 |
| 重启 Node，沿用原数据目录 | 已写入的会话、完整消息、任务、配置和工作文件 | 设备重新登录。运行中的会话会标为 interrupted，计划清除运行标记并记录中断。先核对已有副作用再重试 |
| 搬迁实例 | 保留数据库和插件文件需要 pi-data，保留工作项目需要 pi-workspace | 在停服或一致性快照下备份两卷。另行配置启动令牌和模型访问。避免两个实例同时调度同一套数据 |

[持久化实现](server/store.ts) · [设备登录](server/devices.ts) · [部署复验步骤](docs/README.md#deploy)

## 怎样更新这些图？

1. 图中的节点、箭头和文字定义在 [guide-diagrams.ts](scripts/guide-diagrams.ts)。章节位置和图注在 [guide.json](guide.json)。变更时先检查对应实现和失败分支。
2. 在项目根目录执行 `npm run docs:pdf`。此步通过本机 Edge 排版、检查文字宽度并导出六页 PDF，可用 BROWSER_CHANNEL 指定其他已安装的 Chromium 浏览器。
3. 执行 `npm run docs:build` 更新 SVG、Markdown、内嵌图像的 HTML 和离线包，再运行 `npm run verify-docs`。具体环境见[手册维护说明](README.md#更新手册)。
