/**
 * 会话中继（session-relay）：在互相独立的评审/开发会话之间双向交接，支持一对或多对项目。
 *
 * 结构（适中先进：纯核心 + 端口 + DSH 适配器）：
 *  - core/pairs.ts            配对 normalize / route（纯，可单测）
 *  - core/budgets.ts          滑动窗口预算（纯）
 *  - core/message-format.ts   消息文本（纯）
 *  - core/relay-service.ts    用例层：校验、路由、预算、幂等、记账
 *  - core/ports.ts            PairDirectory / RelayTransport / BudgetStore / DeliveryJournal
 *  - adapters/*               上述端口的 DSH / 内存实现
 *  - tools.ts, index.ts       工具与插件装配
 */
import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline';
import { ConfigPairDirectory } from './adapters/config-pair-directory.js';
import { DshRelayTransport } from './adapters/dsh-transport.js';
import { DshReminderScheduler } from './adapters/dsh-reminder-scheduler.js';
import { DshWorkspacePolicy } from './adapters/dsh-workspace-policy.js';
import { MemoryDeliveryJournal } from './adapters/memory-delivery-journal.js';
import { MemoryThreadLedger } from './adapters/memory-thread-ledger.js';
import { Config, fieldValue, positiveNumber } from './config.js';
import { SlidingWindowBudget } from './core/budgets.js';
import { RelayService } from './core/relay-service.js';
import { createDeveloperSession } from './developer-provision.js';
import { createSessionRelayCreateDeveloperTool, createSessionRelayPendingTool, createSessionSendTool, createSessionWhoamiTool, } from './tools.js';
export { Config };
export const name = 'session-relay';
export const inject = [
    'tools',
    'agents',
    'sessions',
    'schedule',
    'sessionController',
    'systemPrompt',
    'workspaceRegistry',
    'configEditor',
];
const HOUR_MS = 60 * 60 * 1000;
export function apply(ctx, config = {}) {
    const getLimits = () => ({
        budgetEnabled: fieldValue(config.budgetEnabled, false) === true,
        maxPerHour: positiveNumber(fieldValue(config.maxPerHour, 100), 100),
        maxTextLength: positiveNumber(fieldValue(config.maxTextLength, 50000), 50000),
        autoWake: fieldValue(config.autoWake, true) !== false,
        maxAutoWakePerHour: positiveNumber(fieldValue(config.maxAutoWakePerHour, 30), 30),
        maxHops: positiveNumber(fieldValue(config.maxHops, 20), 20),
    });
    const pairs = new ConfigPairDirectory(() => fieldValue(config.pairs, []));
    const budgets = {
        messages: new SlidingWindowBudget(() => getLimits().maxPerHour, HOUR_MS),
        wakes: new SlidingWindowBudget(() => getLimits().maxAutoWakePerHour, HOUR_MS),
    };
    const service = new RelayService({
        pairs,
        transport: new DshRelayTransport(ctx),
        budgets,
        journal: new MemoryDeliveryJournal(),
        threads: new MemoryThreadLedger(),
        reminders: new DshReminderScheduler(ctx),
        workspace: new DshWorkspacePolicy(ctx),
        limits: getLimits,
    });
    // session_whoami stays global (an unpaired session needs it to read its own
    // ID); session_send is added per Agent only while that Agent is in a pair.
    const agentTools = new AgentToolRegistry();
    ctx.tools.include(agentTools);
    ctx.tools.register(createSessionWhoamiTool());
    agentTools.register(createSessionSendTool(service));
    agentTools.register(createSessionRelayPendingTool(service));
    const pairedToolNames = ['session_send', 'session_relay_pending'];
    const syncAgentTools = (agent) => {
        const id = agent.session.id;
        agentTools.set(agent, pairs.isPaired(id) ? pairedToolNames : []);
    };
    const syncAllAgentTools = () => {
        for (const agent of ctx.agents.list())
            syncAgentTools(agent);
    };
    ctx.on('agent/created', ({ agent }) => syncAgentTools(agent));
    ctx.on('loader/volatile-update', () => syncAllAgentTools());
    syncAllAgentTools();
    ctx.tools.register(createSessionRelayCreateDeveloperTool(async (callerSessionId, options) => {
        const result = await createDeveloperSession(ctx, callerSessionId, options);
        syncAllAgentTools();
        return result;
    }));
    ctx.systemPrompt.section({
        name: 'session-relay',
        order: 500,
        text: (context) => {
            const id = context.agent?.session.id;
            if (id === undefined)
                return '';
            const matches = pairs.matches(id);
            if (matches.length === 0)
                return '';
            const lines = matches.map((pair) => {
                const callerRole = pair.developerSessionId === id ? 'developer' : 'reviewer';
                const peerId = callerRole === 'developer' ? pair.reviewerSessionId : pair.developerSessionId;
                const status = ctx.agents.get(peerId) === undefined ? '离线' : '在线';
                return `- ${pair.name}: 你是${callerRole === 'developer' ? '开发' : '评审'}，对端 ${peerId}（${status}）`;
            });
            return [
                '你已连接到会话中继（成对的评审/开发会话通道）。用 session_send 把消息交给对端，收件人由配对自动决定，不用传 to。',
                ...lines,
                '默认 delivery=auto：运行中的对端在下一个 step 被插队引导，空闲对端被唤醒开新回合，冷会话会被恢复。delivery=queue 只追加不唤醒；delivery=schedule 走一次性 Schedule。若属于多对，用 pair=<名称、项目名或 1-based 序号> 指明。结论为 PASS 时停止循环：PASS 不需要回复；每个候选最多回复一次。需要会话 ID 时用 session_whoami。',
                '回复中继消息时，把消息头里的 hop 值加 1 作为 hop 参数传给 session_send；主动首发不用传。请求用 kind=request（可带 awaitReplySeconds 建 thread），回复用 kind=reply 并传消息头里的 threadId（或 replyTo=原 messageId）；要结束用 kind=verdict + verdict=PASS/FAIL。session_relay_pending 可查未回复的请求。',
            ].join('\n');
        },
    });
}
//# sourceMappingURL=index.js.map