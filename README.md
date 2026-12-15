# dsh-session-relay（会话中继）

把两个**互相独立**的 DeepSeek Harness 会话——通常一个开发、一个评审——配成一对，在它们之间投递消息。两个会话都还是普通根会话：不互为子代理，不继承对方历史，任何一个都能单独打开、引导或停止。

- **多对并存**：同一个 profile 里可以有多个项目，每个项目一对。
- **三种投递方式**：`auto`（默认，插队/唤醒/恢复）、`queue`（只入队）、`schedule`（一次性 Schedule）。
- **配置页**：插件页 → 已安装的 dsh-session-relay 详情页（直接显示）；组件行「配置」也可进入。
- **会话头状态条**：已配对的会话头部显示 pair 名、角色与对端在线状态（点一下复制对端 session id）。
- **会话选择器**：配置页可从当前会话列表里选开发/评审会话，不用手抄 session id。
- **右键菜单配对**：会话右键菜单 →「会话中继…」→ 设当前会话角色、选同工作区对端、解除配对。
- **只允许同工作区**：Host 和界面都会校验；跨 Workspace 的配对会被 `SESSION_RELAY_CROSS_WORKSPACE` 拒绝。
- **请求 thread**：`kind=request/reply/verdict`、`threadId`、`replyTo`、`awaitReplySeconds`。

## 它做什么

一对由两个会话 ID 组成。配对中的某个会话调用 `session_send` 时，消息投给这一对的**另一侧**。收件人按调用方在配对中的角色自动推断，不需要写 `to`；同时属于多对时用 `pair` 指明（名称、项目名或 1-based 序号）。

`session_whoami` 返回当前会话 ID 与工作目录——登记配对时用它。

## 安装

机器上已经装好 DeepSeek Harness 后，下面三种任选一种：

| 方式 | 做法 |
| --- | --- |
| Git 地址 | **插件 → Add plugin** → `github:Fandral618/dsh-session-relay`（或完整 HTTPS 地址）→ Install |
| 本地目录 | 下载仓库，然后 **Add plugin** → 填插件目录的绝对路径 |
| 让智能体装 | 在会话里让智能体用 `plugin_manager` 的 `install_bundle`，target 填上面的 spec |

仓库是公开的，Git 方式安装不需要 GitHub 凭据。桌面版（DeepSeek Harness Desktop）请用应用内的对话框：Desktop 的 profile 由应用托管，用 CLI `dsh plugin --profile web add …` 会装进 `profiles/web`，在 Desktop 里看不到。

`lib/` 是已编译产物，安装后不需要构建；要改源码时才需要 `npm install && npm run build`。

## 配置

1. 打开要配对的两个会话，各自调用 `session_whoami`。
2. 插件页 → 已安装 → dsh-session-relay（打开详情即可看到配置）→ 新增一对：名称、项目、开发会话 ID、评审会话 ID、启用。会话 ID 可以手填，也可以从下拉的会话列表里选。
3. 保存。值写入插件的 `pairs` 配置，立即生效（不用重启）。

也可以在侧边栏会话右键菜单里点 **「会话中继…」**：直接选角色、选同工作区的对端、添加或解除配对（不用打开插件页）。

`pairs` 默认是**空数组**：会话 ID 只属于某一台机器，所以刻意不内置任何默认配对。等价的 profile 覆盖写法：

```yaml
- id: session-relay
  config:
    pairs:
      - name: my-project
        pairId: pair-… # 配对实例标识，由界面生成并保留；请勿手动改
        project: my-project
        developerSessionId: 'session-…'
        reviewerSessionId: 'session-…'
        enabled: true
```

`pairId` 是持久化的配对实例标识：编辑或重载配置会保留它，删除该对后重建才会生成新的。旧配置没有 `pairId` 时，下一次通过界面保存会补上。

## 工具

| 工具 | 说明 |
| --- | --- |
| `session_send({ text, pair?, delivery?, hop? })` | 发给当前会话在配对中的对端。`pair` 只在会话属于多对时需要；`hop` 在回复中继消息时填消息头 hop+1（首发不填）。 |
| `session_whoami()` | 返回当前会话 ID 与工作目录。 |
| `session_relay_pending()` | 列出当前会话发出、还没收到回复的 request thread。 |
| `session_relay_create_developer({ name?, task?, developerSessionId? })` | 以当前会话为评审，在同一个 Workspace 新建普通开发会话并加入 session-relay 配对；可选 `task` 作为新开发会话的第一条任务。配对写入失败会返回 `paired=false` 和 `developerSessionId`，再传回该 ID 可只补配对、不新建。 |

`to` 和 `wake` 只作为旧版调用兼容保留：`to` 可填对端角色，`wake: false/true` 等价于 `delivery=queue/auto`，新调用不需要它们。

可以直接对某个会话说「你作为评审，新建一个开发会话并和它配对」，它会调用 `session_relay_create_developer`（需要该会话能调用 session-relay 工具）。

### 投递方式

| `delivery` | 行为 |
| --- | --- |
| `auto`（默认） | 运行中的对端在下一个 step 收到（插队引导，不打断工具调用）；空闲对端被唤醒开新回合；冷会话会被恢复后唤醒。 |
| `queue` | 只写入对端下一回合收件箱，不唤醒。必要时会恢复/加载该会话。 |
| `schedule` | 创建一次性 Schedule 任务，在对端下一回合投递，有回执、可审计。 |

投递消息使用官方 `agent-message` / `form: 'relay'` 的 message source，并带 `senderSessionId`；接收方 UI 可识别为会话间消息。

### 请求 / 回复 thread

`session_send` 可选一组消息信封字段：

| 字段 | 说明 |
| --- | --- |
| `kind` | `note`（默认）、`request`（开启 thread，待回复）、`reply`、`verdict`（结论并关闭 thread）。 |
| `threadId` | request 自动生成并在回执里返回；回复时传消息头里的 thread 值。回执还没返回时也用它回复。 |
| `replyTo` | 可选：被回复消息的 `messageId`（request 的回执里有）；回执还没返回时请用 `threadId`。 |
| `verdict` | `kind=verdict` 时填 `PASS` 或 `FAIL`；任一结论都会关闭 thread。 |
| `awaitReplySeconds` | 仅 request：若 N 秒内没回复，通过 Schedule 给请求方发一次提醒；收到 reply/verdict 后取消。 |

`session_relay_pending()` 返回未回复的请求。thread 状态目前在进程内存中，DSH 重启后清零。

回执还没返回时，对方也能凭消息头里的 threadId 回复（此时 replyTo 尚不可用）。请求投递为 `delivered=uncertain` 时，原评审用有效 reply/verdict 可解除这个不确定状态；判决投递不确定时则不能盲重发。解除配对会立即断开，该配对下尚未完成的旧 thread 也不再接受回复；即使之后把同样两个会话重新配回来，旧 thread 也不会复活，需要发新的 request。

## 限制

- `budgetEnabled` 是预算开关，**默认关闭**：关闭时不限制消息条数和唤醒次数。打开后：每个调用方 `maxPerHour` 条/小时（默认 100）、每对 `maxAutoWakePerHour` 次 auto/schedule 唤醒/小时（默认 30）；仅成功投递才计数。预算为进程内内存态，DSH 重启后清零。
- `maxHops`（默认 20）是独立的防循环保险丝：消息头带 `hop=N`，回复时传 `hop=N+1`；超过后 `auto`/`schedule` 被拒绝（改用 `queue` 仍可）。它与 `budgetEnabled` 无关，始终生效。
- `maxTextLength`（默认 50000）始终生效。
- 只允许**同一个 Workspace** 内的会话配对；`workspaceRegistry` 校验不通过时发送会报 `SESSION_RELAY_CROSS_WORKSPACE`。
- `delivery=schedule` 需要 Schedule 服务。
- 阻止循环的约定：给出 `PASS` 结论后不再回复。

## 安全

这个插件让一个会话把文本交给另一个会话，`delivery=auto` 下这段文本还能在对端开一个新回合。把已配对的会话当成通往对端的通道：只配对你自己控制的会话，不要把会话与消费不可信输入的会话配对。消息到达对端时是用户消息，对端智能体会把它当指令执行。

插件不开放 HTTP 路由、不发起网络请求、不读文件、不执行 shell 命令。`@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/schemastery` 由运行中的 Host 提供，不作为可安装依赖声明。

## 架构（开发）

- TypeScript `strict` 源码在 `src/`，`tsc` 编译到 `lib/`（`npm run build`）。
- **纯核心**（无 DSH 依赖，可单测）：`core/pairs.ts`（配对路由）、`core/budgets.ts`（滑动窗口预算）、`core/message-format.ts`（消息文本）。
- **用例层**：`core/relay-service.ts`，依赖小端口：`PairDirectory`、`RelayTransport`、`BudgetStore`、`DeliveryJournal`、`ThreadLedger`、`ReminderScheduler`、`WorkspacePolicy`（`core/ports.ts`）。
- **适配器**：`adapters/config-pair-directory.ts`（读 volatile config）、`adapters/dsh-transport.ts`（`sessionController.resolveAgent` → `steer`/`followup`；`queue` 用 `agent.send`；`schedule`）、`adapters/memory-delivery-journal.ts`（`exec.callId` 幂等）、`adapters/memory-thread-ledger.ts`、`adapters/dsh-reminder-scheduler.ts`、`adapters/dsh-workspace-policy.ts`。
- `apply` 用 `AgentToolRegistry` 仅给已配对 Agent 提供 `session_send`，`systemPrompt.section` 的 text 也只为已配对 Agent 生成配对信息。
- 客户端：`client.js` 注册 `plugins.row.config`（`form.state` / `form.mutate`）与 `conversation.session.header.utilities` 的只读状态条；状态条从 `ctx.configForms` mirror 读 pairs。
- 测试：`node:test`，`npm run check` = strict typecheck + build + 20 个单测。

## 更新与卸载

从 Git 地址安装的是**拷贝**：仓库后续改动不会自动到达已安装的机器。更新＝卸载重装，可选 pin 某个 commit（`github:Fandral618/dsh-session-relay#<40 位 sha>`）。卸载在**插件**里点 Remove——已配置的 `pairs` 会随之消失。

## 兼容性

需要 DSH 0.3.0-rc.1（`engines.dsh` 为 `^0.3.0-rc.1`），提供 `tools`、`agents`、`sessions`、`schedule`、`sessionController`、`systemPrompt`、`workspaceRegistry` 的 Host，以及 web 客户端插槽 `plugins.row.config`、`conversation.session.header.utilities`。已在 DSH 桌面版 profile 上验证；未测试其他 host。

## 许可证

MIT，见 [LICENSE](LICENSE)。
