# DSH Web 核心功能核查

**当前仍有功能差异。** 本次实际跑通了后台命令、三种自动化投递、一层异步子会话和带版本检查的共享任务板。对照基准是 DeepSeek Harness [e018ed8](https://github.com/deepseek-ai/deepseek-harness/tree/e018ed8b99eca2bef24dcd5299146e4e9ab002c4)，本项目验证版本为 [8879f54](https://github.com/baozibz/pi-dsh-web/commit/8879f544156fc0a80ef6363e7f98770a3480a7ee)。本次检查读取上游源码，在 Pi 端跑测试。未运行两套产品的逐屏差分测试。

先读[标准预设](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/standard.patch.yml#L23)，再看具体工具注册、执行函数、服务状态和页面订阅。上游主配置中关闭的工具可能由预设重新启用。[145 个配置项](FEATURES.md)包含服务和配置覆盖，无法据此计算完成率。

## 会话切换与并发提交

- **草稿归属。** [浏览器测试](test/drafts-browser.ts)延迟创建和发送回执。切到另一工作区或在原会话继续输入，已有文字和新附件都会保留。旧版无归属的空白草稿只有在单工作区时才会迁移。
- **队列可见性。** [双后端测试](test/queue.test.ts)让 Pi 和真实 OpenCode CLI 连接本机可控模型，核对重复提交只执行一次、相同文字且不同 ID 分别处理、插话优先、历史与事件预览一致。未执行队列存在服务内存中。写入消息的请求 ID 与消息在同一 SQLite 事务保存，最近记录按会话保留 64 个。
- **通知和并发编辑。** [会话收尾](server/engine.ts#L112)统一检查在工作流期间抵达的子会话报告和后台通知。[任务板测试](test/team-browser.ts)暂缓事件触发的刷新，确保用户确认重新读取后能在编辑框看到新版本。

## 后台任务

| 操作 | 上游依据 | Pi 实现和验证结果 |
| --- | --- | --- |
| 把长命令交给后台 | [PowerShell 等待与转后台](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/shell/tool-pwsh/src/index.ts#L337) | [Jobs.execute](server/jobs.ts#L339) 支持 `run_in_background`。前台等待超过 `timeoutMs` 时，支持后台任务的预设返回 `promoted` 和任务 ID。显式后台任务不受该计时器终止。实际启动进程验证。 |
| 列表和归属 | [job_list](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/jobs/tool-jobs/src/index.ts#L532)、[按会话订阅](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/client/ui-jobs/src/client/index.ts#L50) | [任务过滤](server/jobs.ts#L58) 和 [面板刷新](web/jobs.ts#L165) 共同按工作区和会话过滤。Edge 验证 A → B → A，B 看不到 A 的任务，跨会话停止请求被拒绝。前台命令在转后台前隐藏。 |
| 查看网页输出 | [单任务 job.follow](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/api/job-controller/src/types.ts#L48-L88) 使用绝对字节位置 | [jobUpdates](server/jobs.ts#L71) 批量返回任务状态和新增文本。浏览器按 UTF-16 位置续读。两份各 48,003 个 ASCII 字符的日志只剩 3 个未读时，JSON 从 96,649 字节减至 586 字节。[对照测试](test/job-updates.test.ts)记录响应长度，未包含 HTTP 头、压缩和首屏开销。 |
| 增量读与等待 | [job_output](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/jobs/tool-jobs/src/index.ts#L422) | [读取游标](server/jobs.ts#L168) 按模型已读位置返回 `text`。面板查看和展开不移动游标。等待默认关闭，开启后默认 30 秒、最多 600 秒。超时和用户插话均可提前返回，进程保留。已测试重复读、长输出、转义字符和丢失标记。 |
| 终止与失败 | [job_kill](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/jobs/tool-jobs/src/index.ts#L555) | [请求取消](server/jobs.ts#L203) 区分正在停止、已取消、失败和正常结束。保留原因和退出码。模型终止运行中的命令需要批准。实测退出码 7、停止、刷新及已结束状态。 |
| 完成后通知 | [完成时的投递](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/jobs/tool-jobs/src/index.ts#L352) | [notifyOwner](server/engine.ts#L135) 只唤醒符合条件的原主会话。正常或失败结束且尚未收取时可通知，已取结果不重复唤醒。夹具验证了启动、通知和取结果流程。真实 Codex 另行验证主动读取。 |

**仍有差异**

- 上游[缓冲区](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/jobs/jobs-local/src/index.ts#L37)按 UTF-8 字节设置运行中和结束后的保留量。Pi 合并标准输出与错误输出，默认保留末尾 64000 个 UTF-16 代码单元，单次模型读取最多 18000 个。出现 `gap` 说明此前部分未读输出已丢失，`more` 说明可以继续读。
- Pi 在主会话空闲后处理通知，连续自动唤醒最多三轮，和子会话报告共用上限。唤醒会产生模型调用。手工启动或主动终止的命令不会触发自动唤醒。未实现上游完整的步骤收件箱、并行读取协调及通用最终结果任务。
- 工作台手工任务有单独入口，默认超时 600 秒。模型不能读取手工任务。任务注册表在服务内存中，刷新浏览器可以重新查看，重启服务无法恢复正在跑的命令与面板记录。异常强杀服务时无法保证清理全部系统子进程。
- [精简预设](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/minimal.patch.yml#L48)里的持久 Shell 没有移植。Pi 的模型命令使用独立进程，工作台的交互终端单独保持会话。

## 自动化和子会话

| 能力 | 上游依据 | 本地实现与边界 |
| --- | --- | --- |
| 日历规则 | [日历参数](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/schedule/tool-schedule/src/index.ts#L219)、[日历校验](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/util/time/src/rrule.ts#L293) | [时间计算](server/schedule.ts) 支持 UTC、TZID、COUNT、UNTIL、星期及月内位置等常用规则。已测上海时区、每月最后一个工作日、单次耗尽和部分非法组合。未验证所有 BY 组合、夏令时跳变或超长历史序列。另保留分钟、Cron 和单次入口。 |
| 投递到哪一段对话 | [三个目标与合并投递](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/schedule/tool-schedule/src/index.ts#L236)、[调度器](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/schedule/schedule/src/domain.ts#L1200) | [保存与运行](server/automation.ts#L49) 支持 `this_session`、`new_once`、`new`。每种目标各执行两次，检查会话 ID 和执行记录。已有目标忙时延期，空闲后合并错过的周期。手动运行遇忙会拒绝。单实例轮询，保留最近 50 条执行记录。 |
| 自动化权限 | [模型的创建和编辑工具](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/schedule/tool-schedule/src/index.ts#L378) | 通过 [Pi 工具](server/builtins.ts#L155) 创建和编辑需要审批。已有会话的完全访问在自动运行时降为询问，原设置不变。实际计时触发测试覆盖了忙时等待、审批拒绝和一次性结束。 |
| 异步委派 | [启动与继承](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/subagent/tool-subagent/src/index.ts#L220)、[等待](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/subagent/tool-subagent-control/src/wait-agent.ts#L91) | [ChildAgents](server/agents.ts#L14) 支持 `subagent`、`subagent_fork`、`list_agents`、`send_message`、`wait_agent`。夹具验证立即返回、历史继承、等待收取、空闲唤醒、续聊及跨主会话拒绝。仅支持直属只读子会话，未实现任意层级和同级互发。 |
| 手动停止子会话 | [标准预设的 interrupt 开关](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/standard.patch.yml#L88) | 上游标准预设关闭模型工具 `interrupt_agent`。Pi 从「子会话与工作流」手动停止，Edge 验证子会话停止且父会话仍空闲。顺序工作流仍逐步等待。 |

## 团队共享任务

在主会话发送 `/team`，打开「共享任务板」。[第 11 章](docs/README.md#team) 用两项检查和一份报告复现阻塞、就绪和版本冲突。卡片表示分工和进度，后台命令由独立的 Jobs 服务管理。认领不会启动进程，完成也不会把工作结果投递给主会话。

| 核查项 | 上游依据 | Pi 的实现和可观察结果 |
| --- | --- | --- |
| 装配与模式 | [四个团队工具](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/team/tool-agent-team/src/index.ts#L137)、[主会话开关](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/team/agent-team/src/index.ts#L112) | [Pi 注册](server/tools/collaboration.ts#L21)与 [HTTP 接口](server/api/sessions.ts#L141)复用同一个命令处理函数。按轮次加载工具，每次调用重新核对团队开关。关闭后任务仍保存在主会话。 |
| 多项依赖 | [完整依赖图校验](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/team/agent-team/src/task-graph.ts#L27) | [候选任务检查](server/team.ts#L105)遍历每条可达分支，拒绝重复项、缺失项、已删除项、自依赖和间接环。两个前置只完成一个时，第三项无法认领。 |
| 并发与归属 | [八种状态操作](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/team/agent-team/src/task-board.ts#L119) | [版本和权限检查](server/team.ts#L136)先核对版本，再检查角色和动作。两次同版本认领只能一次成功。子会话可领取就绪任务，只有主会话允许改派。被引用的任务不能删除，已删除项保留最后快照。 |
| 写入范围 | [路径标准化](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/team/agent-team/src/validation.ts#L24)、[范围重叠](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/team/agent-team/src/task-view.ts#L30) | [实时计算](shared/board.ts#L22)按完整路径段匹配。待处理或进行中的任务只与其他进行中的任务比较。重叠时双方可以协调分工，文件权限不变。 |
| 页面与恢复 | [侧栏内容](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/client/ui-agent-team/src/client/TeamBoard.tsx#L43) | [会话面板](web/app.ts#L201)展开查看说明、负责人和版本。[任务板](web/team-board.ts#L47)支持筛选、编辑、多选前置、冲突后重新读取。旧数据迁移测试验证两次服务重启。 |

**兼容范围**

- 采用单个 Node 服务和 SQLite 会话快照。服务内同步读写保护同一任务的版本，未做多实例并发协调。上游维护按事件追加的团队日志，本项目不支持逐版本回看。
- 成员限主会话及其直属只读子会话。工具可按名称或会话 ID 指派，不能跨团队。任务就绪不会自动发送消息。界面可手动继续对话，模型可使用 `send_message`。
- 四个新工具为 `team_task_create`、`team_task_list`、`team_task_get`、`team_task_update`。旧的 `team_assign` 限主会话，和网页 `/api/board` 一样，修改已有记录需提供 `revision`。原有单依赖数据可继续读取。每张板最多保留 256 个未删除项，长列表可提前分页。

## 运行时插件

对照上游的[插件管理](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/boot/plugin-manager/README.zh.md)和[标准预设](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/bundle/web-app/presets/standard.patch.yml)，本仓库用 Pi 工具工厂和 Worker 适配。

- [六个内置组](server/builtins.ts)支持模式筛选。停用模型工具不终止已有作业，不暂停计划，也不禁用人工终端。
- [本地插件](server/extensions.ts)默认停用，配置写入 SQLite。扫描只读清单和入口，更新时先启动新实例，成功后替换。启用需要信任本机代码，Worker 没有主机权限隔离。
- [本机夹具](test/app.test.ts)验证审批、拒绝、撤回和模式过滤。[生命周期测试](test/extensions.test.ts)覆盖初始化、热重载、退出、重启和损坏清单。[浏览器测试](test/extensions-browser.ts)核对按钮和指令。[真实 Codex 测试](test/real-extension.ts)验证工具调用、准确统计和随机值回传。
- 尚未提供 Cordis 包兼容、在线安装任意 npm 包和任意浏览器代码注入。前端只接收声明式按钮与草稿指令。

[架构图解](ARCHITECTURE.md)和[六页图册](docs/architecture.pdf)进一步标出了工具请求、审批、取消、插件实例替换以及后台任务的读取与通知路径。

## 其他明确缺口

以下项目按源码与工具注册情况判断。表中的测试只覆盖列出的操作。

| 功能 | 已有能力 | 缺口 |
| --- | --- | --- |
| 文件操作 | [工作区](server/store.ts)支持读取、精确编辑、写入、冲突检查和撤销。真实模型验证读取与写入审批。 | 未提供[多文件 apply_patch](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/fs/tool-fs/src/apply-patch.ts#L22)。路径限制和工具审批不能提供操作系统级沙箱。 |
| 会话和目标 | [会话服务](server/api/sessions.ts)提供流式事件、排队、插话、回退、压缩和重启恢复。目标支持文本更新、暂停和有限轮次续跑。 | 缺少[跨会话投递](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/session/tool-session-control/src/index.ts#L70)及[目标的版本化创建和更新](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/goal/tool-goal/src/index.ts#L221)。没有完整重放上游事件日志。 |
| 文档 | [浏览器预览](web/preview.ts)提取正文和表格，Edge 测了 DOCX。 | 缺少[document_render、document_convert 和 document_recalculate](https://github.com/deepseek-ai/deepseek-harness/blob/e018ed8b99eca2bef24dcd5299146e4e9ab002c4/packages/document/tool-document/src/index.ts#L184)。 |
| 扩展和服务 | [本地目录](shared/catalog.ts)、[MCP stdio](server/process.ts)、按需配置的网页工具、批量读取与文本扩展。 | 未移植通用 PTC、Cordis 插件宿主、官方插件市场、云端同步及远程设备桥接。见[预设对照](FEATURES.md)。 |

## 复验

在 Node.js 24 环境先运行 `npm ci` 和 `npm run build`。浏览器验证默认使用 Edge。模型验证采用临时工作区，调用真实模型会产生用量。

| 命令 | 对应证据 |
| --- | --- |
| `npm run verify-extensions`、`npm run verify-codex-extension` | Edge 桌面与手机布局、真实 Codex 单次批准与统计结果核对均通过。 |
| `npm test` | 启用本机 OpenCode CLI 后 63 项测试通过，无跳过。包括[真实进程与任务归属](test/jobs.test.ts)、[Pi 夹具、子会话和调度](test/app.test.ts)。夹具使用本机 HTTP 服务控制模型响应。 |
| `npm run verify-chat` | Edge 验证跨工作区草稿隔离、慢响应、刷新、排队及插话顺序。 |
| `npm run verify-jobs` | [Edge 双会话测试](test/jobs-browser.ts)验证输出、取消、失败、展开、刷新和停止子会话。 |
| `npm run verify-codex-job` | [真实 Codex](test/real-job.ts)只放行预期的固定读取命令。校验 `pwsh` 和 `job_output` 的同一任务 ID、退出码、随机值、模型回答及页面任务来源接口。实测模型为 `gpt-6.3-astra`。 |
| `npm run smoke`、`npm run verify-write` | [Edge 与 Qwen3](test/browser.ts)实际执行日历任务并查看记录，检查终端、工具轨迹、刷新和窄屏，再[批准写入并撤销](test/real-write.ts)。 |
| `npm run verify-team` | [Edge 任务板验收](test/team-browser.ts)覆盖多前置、范围重叠、旧版本保存、状态切换、会话侧栏、关闭后重开和 390 像素窄屏。 |
| `npm run verify-codex-team` | [真实 Codex](test/real-team.ts)以只读文件权限执行列表、获取、认领和完成。核对了任务说明中的随机编号、最终负责人和 v3。 |
| `npm run verify-docs` | [导读检查](test/docs.ts)实际下载 HTML 和 ZIP，比对原始文件与解压内容，在浏览器中逐章检查在线版、离线版和无脚本正文。 |

本次环境为 Windows，未实际运行 Linux 容器。Docker 和 CI 只保留模板。上游仓库只用作源码对照，构建与运行均不需要 DSH。
