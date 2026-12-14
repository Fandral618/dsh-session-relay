/** Tool definitions: session_whoami and session_send. */
import { defineTool } from '@deepseek-ai/dsh-tools';
export function createSessionSendTool(service) {
    return defineTool({
        name: 'session_send',
        host: 'independent',
        description: '向当前会话所属中继配对的对端发送消息。收件角色由调用方在配对中的角色自动决定，无需填写 to。' +
            'delivery 默认 auto：运行中的对端在下一个 step 被插队引导，空闲对端被唤醒开新回合，冷会话会被恢复。' +
            'delivery=queue 只追加到下一回合，不唤醒；delivery=schedule 走可审计的一次性 Schedule。' +
            '同一会话属于多对时，必须用 pair 指明配对（名称、项目名或 1-based 序号）。',
        parameters: {
            text: {
                type: 'string',
                required: true,
                description: '消息正文；写清 commit/卡片/证据，或结论/发现。会自动加上来源说明头。',
            },
            pair: {
                type: 'string',
                description: '当前会话属于多对时，用配对名称、项目名或 1-based 序号指明其中一对。',
            },
            delivery: {
                type: 'string',
                enum: ['auto', 'queue', 'schedule'],
                description: 'auto（默认）：运行中的对端在下一个 step 被插队引导，空闲对端被唤醒，冷会话被恢复。' +
                    'schedule：以一次性 Schedule 投递到对端下一回合（可审计）。queue：只追加不唤醒。',
            },
            hop: {
                type: 'number',
                description: '收到中继消息时，把消息头里的 hop 值加 1 传入；主动首发不填（默认 1）。超过 maxHops 时 auto/schedule 会被拒绝。',
            },
            to: {
                type: 'string',
                enum: ['developer', 'reviewer'],
                description: '可选兼容参数：本配对另一端角色。方向自动推断，通常应省略。',
            },
            wake: {
                type: 'boolean',
                description: '旧版兼容参数：false 等同 delivery=queue，true 等同 delivery=auto。建议直接用 delivery。',
            },
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    delivered: { type: 'string', required: true },
                    direction: { type: 'string', required: true },
                    pair: { type: 'string', required: true },
                    targetSessionId: { type: 'string', required: true },
                    callerSessionId: { type: 'string', required: true },
                    ref: { type: 'string', required: true },
                    note: { type: 'string', required: true },
                    messageId: { type: 'string' },
                },
            },
            render: (_args, value) => [
                {
                    type: 'text',
                    text: `delivered=${String(value.delivered)} pair=${String(value.pair)} direction=${String(value.direction)} ` +
                        `target=${String(value.targetSessionId)} ref=${String(value.ref)}` +
                        (value.messageId === undefined ? '' : ` messageId=${String(value.messageId)}`) +
                        ` (${String(value.note)})`,
                },
            ],
        },
        async execute(args, exec) {
            const caller = exec.agent;
            const callerSessionId = caller?.session?.id;
            if (caller === undefined || callerSessionId === undefined) {
                throw new Error('session_send 必须由带会话的智能体调用');
            }
            const result = await service.send({
                callerSessionId,
                text: String(args.text ?? ''),
                pairHint: typeof args.pair === 'string' ? args.pair : undefined,
                to: args.to === 'developer' || args.to === 'reviewer' ? args.to : undefined,
                delivery: args.delivery === 'auto' || args.delivery === 'queue' || args.delivery === 'schedule'
                    ? args.delivery
                    : undefined,
                wake: typeof args.wake === 'boolean' ? args.wake : undefined,
                hop: typeof args.hop === 'number' ? args.hop : undefined,
                signal: exec.signal,
                idempotencyKey: typeof exec.callId === 'string' ? `${callerSessionId}:${exec.callId}` : undefined,
            });
            return {
                delivered: result.delivered,
                direction: result.direction,
                pair: result.pair,
                targetSessionId: result.targetSessionId,
                callerSessionId: result.callerSessionId,
                ref: result.ref,
                note: result.note,
                ...(result.messageId === undefined ? {} : { messageId: result.messageId }),
            };
        },
    });
}
export function createSessionWhoamiTool() {
    return defineTool({
        name: 'session_whoami',
        host: 'independent',
        description: '返回当前会话的 Session ID 与工作目录。登记中继配对时用它。',
        parameters: {},
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    sessionId: { type: 'string', required: true },
                    cwd: { type: 'string', required: true },
                },
            },
            render: (_args, value) => [
                { type: 'text', text: `sessionId=${value.sessionId} cwd=${value.cwd || '(未知)'}` },
            ],
        },
        execute(_args, exec) {
            const session = exec.agent?.session;
            if (session === undefined)
                throw new Error('session_whoami 必须由带会话的智能体调用');
            return {
                sessionId: session.id,
                cwd: session.header?.cwd ?? '',
            };
        },
    });
}
//# sourceMappingURL=tools.js.map