# 在工作台里使用 OpenCode

在输入框上方点 **Pi → OpenCode**，再在右下角选模型。前者决定谁调度对话和工具调用，后者决定请求交给哪个模型。可以选用已有的 Codex 登录，也可以用本机 Ollama。第一次使用、旧会话和没有指定后端的 API 请求默认走 Pi。

![OpenCode 配合 Codex 从只读工作区读取 note.txt，工具结果和最终编号都留在对话中](assets/guide/opencode.png)

图中左下方是 **OpenCode** 和 **仅可查看**，右下方是模型 `gpt-6.3-astra`。展开「read · 已执行」能看到文件里的真实编号。图中编号由测试临时生成，每次运行都会不同。

## 如果菜单只有「如何启用」

在**运行 Node 服务的机器**安装可信的 OpenCode CLI。本次在 Windows x64 上验证了 1.19.6。CLI 需要支持 [OpenCode ACP](https://opencode.ai/docs/cli/acp/)、`--pure` 和 HTTP MCP。如果已有原生可执行文件，直接跳到设置路径。

### Windows x64 的可复现实例

在项目根目录的 PowerShell 运行下面三行。安装位置在被 Git 忽略的 `.local` 内，不会给项目增加运行依赖。

```powershell
npm install --prefix .local/opencode --no-save --no-audit --no-fund --ignore-scripts opencode-ai@1.19.6
$bin = (Resolve-Path .local/opencode/node_modules/opencode-windows-x64/bin/opencode.exe).Path
& $bin --version
```

把 `$bin` 的实际值写进根目录 `.env`。例如项目位于 `D:/code/pi-dsh-web` 时可写成下面这样。保留原有的令牌和模型设置，已有同名项时替换它。

```dotenv
PI_OPENCODE_BIN=D:/code/pi-dsh-web/.local/opencode/node_modules/opencode-windows-x64/bin/opencode.exe
```

其他系统请填写本机可执行文件的绝对路径，例如 `PI_OPENCODE_BIN=/usr/local/bin/opencode`。不要填写一整条命令、额外参数或 Windows 的 `.cmd` 包装脚本。重启服务（`npm start`），再刷新页面。先等待已有任务结束，避免中断正在进行的命令。

### 用一份新文件验收

1. 在当前工作区的文件面板里保存一个 `note.txt`，只写一个随手生成的编号。云端模型会收到工具结果，示例请用无敏感信息的临时文件。
2. 新建会话，选 **OpenCode → 标准模式 → 仅可查看**，选择支持工具调用的模型。在输入框发送「请调用 read 读取 note.txt，只回复文件里的编号」。提问中不要包含答案。
3. 核对工具返回值、最终回复和磁盘内容。只有模型测试连接成功，还无法证明 CLI 与工具能配合工作。
4. 这一轮结束后，点 **OpenCode → Pi**。历史记录和模型选择会保留。还可以刷新，确认本会话仍使用 Pi。

浏览器会记住最后一次选择，供下一次新建会话使用。已有会话从服务端读取自己的后端。未配置 CLI 时，新草稿选择 Pi。已有 OpenCode 会话如果找不到程序，会提示错误，恢复路径或手动切回 Pi 即可。

## 一次读取经过哪些进程

```mermaid
sequenceDiagram
    participant UI as 浏览器
    participant H as Node 工作台
    participant O as OpenCode CLI
    participant M as 模型端点
    UI->>H: 提交消息，后端为 opencode
    H->>O: ACP 初始化，注册本轮 MCP 工具，发送提示
    O->>H: 请求模型 workbench/selected
    H->>M: Pi AI 发送历史、系统提示和可用工具
    M-->>H: 调用 read，路径为 note.txt
    H-->>O: 返回本轮 MCP 工具别名和参数
    O->>H: MCP tools/call
    H->>H: 核对参数，调用工作区 read，记录结果
    H-->>O: 工具执行结果
    O->>H: 继续请求模型
    H->>M: 追加原始工具结果
    M-->>H: 编号
    H-->>UI: 推送文字并保存消息
    H-->>O: 流式完成
    O-->>H: ACP 结束本轮
    H-->>UI: finished
```

- [Engine.run](server/engine.ts) 先读取会话的历史、摘要、预设、目标、工作区规则和可用工具。[后端注册表](server/backends.ts)按会话选择适配器。[Pi 适配器](server/pi.ts)调用 Agent Core，OpenCode 分支创建 [OpenCodeAgent](server/opencode.ts)。后台状态通知、子会话和自动化任务也从同一个运行入口进入。
- [ACP 进程](server/opencode.ts) 使用临时目录启动 `opencode acp --pure`，通过标准输入输出交换 JSON-RPC 消息。每次提示独立创建一个 ACP 会话。跨轮记忆由工作台 SQLite 保存，不导入本机的 OpenCode 历史、插件与登录。
- [本机桥接服务](server/opencode-bridge.ts) 只在本轮监听 `127.0.0.1` 的随机端口。模型接口和 MCP 工具接口都检查临时令牌。OpenCode 负责发起模型步骤、分派 MCP 工具、接收结果和决定继续或结束。工作台使用自己保存的原始对话组装模型请求，保留工具调用 ID、图片和模型专有内容。OpenCode 生成的系统提示和重写后的消息不会覆盖这些记录。
- [模型适配器](server/models.ts) 按工作台配置调用 Codex 或兼容端点。模型登录、接口密钥和网页启动令牌不通过环境变量传给 CLI。CLI 仍会处理本轮输入、模型输出和工具结果，应视为受信任的本机程序。临时目录和工具过滤无法隔离恶意程序。
- 模型看到 `read` 等原始工具名，OpenCode 收到对应的 `pi_toolN` 别名。桥接服务只接受本轮尚未执行、工具名与参数均匹配的调用，然后验证参数并串行执行。重复调用或参数被更改时终止本轮。工作台继续负责审批、命令输出、文件修改和插件停用检查。OpenCode 自带的文件、终端工具和原生插件不在这条路径内。

## 切换和停止时会发生什么

| 操作 | 工作台行为 |
| --- | --- |
| 已有会话变更后端 | 运行中拒绝切换。结束后可通过 `POST /api/update` 提交 `{"id":"会话 ID","backend":"opencode"}`，换回时用 `pi`。请求沿用工作台认证。 |
| 新建、分叉与委派 | `POST /api/new` 可传 `backend`。分叉与子会话继承来源会话的选择。子会话仍受原有只读与团队权限限制。 |
| 自动化任务 | 新建目标会话时使用任务里的后端。投递到已有会话时沿用目标的后端和模型。「首次新建，之后复用」改选后端后会在下次运行创建新会话。 |
| 运行中追加消息 | 引导消息在下一次模型请求前加入。普通排队消息等当前提示结束后，用新 ACP 进程处理。 |
| 点击停止 | 取消模型请求和待审批调用，向 CLI 发出取消通知，关闭本轮端口并清理临时目录。已经独立运行的后台命令请在后台面板单独停止。 |

## 故障定位与自动验证

| 观察到的现象 | 下一步 |
| --- | --- |
| 只有「如何启用」 | 看服务端的 `PI_OPENCODE_BIN` 是否为绝对路径、文件是否存在、服务账号是否能执行。路径检测通过只代表找到了文件。 |
| 提前退出、初始化超时或工具未装入 | 用服务账号检查 CLI 版本、`acp --help` 和本机回环访问。初始化及建会话限时 45 秒，每次提示限时 30 分钟。 |
| 工具卡停在等待 | 查看当前会话的待审批项。网络访问、插件和命令仍受工作台规则约束，模型无法替用户批准。 |
| 没有文件工具 | 检查是否处于聊天预设，选标准模式再试。计划模式和仅可查看都会限制可修改的工具。 |
| 模型返回认证错误 | 在工作台的「模型与密钥」测试同一模型。使用 Codex 时检查运行服务的系统账号及其登录。 |

```sh
npm run verify-opencode
npm run verify-opencode-real
```

第一条使用 [预设模型响应](test/app.test.ts) 和已配置的真实 CLI，检查切换、写入审批、插件、停止、越权工具拒绝、排队、自动化和后台唤醒。未设置路径时需要 CLI 的用例会跳过，请看测试汇总中的 skipped。

第二条启动 [独立工作区和浏览器](test/real-opencode.ts)，通过界面选择 OpenCode，校验随机编号和切换结果。默认用 Edge 和 `PI_CODEX_MODEL`，会实际请求模型，可能消耗额度。若要改用本机 Ollama，在 PowerShell 先设置 `$env:TEST_MODEL='qwen2.5:7b'`。测试使用回环地址 11434 端口，模型需已安装。本次两种路径均已验证。

## Docker 可选配置

[默认 Compose](compose.yaml) 保持只需 Pi。若需启用 OpenCode，请准备与容器架构匹配、能以 `node` 用户执行的 Linux 原生二进制，并在宿主机的 `.env` 填写 `OPENCODE_LINUX_BIN` 的绝对路径。Windows 的 `.exe` 无法直接在 Linux 容器中运行。

```sh
docker compose -f compose.yaml -f compose.opencode.yaml up --build -d
```

[覆盖模板](compose.opencode.yaml) 将该文件只读挂载到容器内的 `/usr/local/bin/opencode`，继承原来的数据卷、工作区和模型配置。宿主机 Codex 登录不会随文件进入容器。此模板还没有在 Docker 引擎上实测。

[返回项目首页](README.md) · [系统架构](ARCHITECTURE.md) · [模型与工具详解](docs/README.md#engine)
