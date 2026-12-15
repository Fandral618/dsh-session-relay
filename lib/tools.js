/** Tool definitions: session_whoami and session_send. */
import { defineTool } from '@deepseek-ai/dsh-tools';
export function createSessionSendTool(service) {
    return defineTool({
        name: 'session_send',
        host: 'independent',
        description: '向当前会话所属中继配对的对端发送消息。收件角色由调用方在配对中的角色自动决定，无需填写 to。' +
            'delivery 默认 auto：运行中的对端在下一个 step 被插队引导，空闲对端被唤醒开新回合，冷会话会被恢复。' +
            'delivery=queue 只追加到下一回合，不唤醒；delivery=schedule 走可审计的一次性 Schedule。' +
            '同一会话属于多对时，必须用 pair 指明配对（名称、项目名或 1-based 序号）。' +
            '要追踪请求/回复：请求传 kind=request（可带 awaitReplySeconds），回复带 threadId 且 kind=reply/verdict（回执未返回前也能用消息头里的 threadId 回复，不要只用 replyTo），' +
            'kind=verdict 时同时传 verdict=PASS 或 FAIL 来关闭该 thread。',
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
            kind: {
                type: 'string',
                enum: ['note', 'request', 'reply', 'verdict'],
                description: '消息类型：note（默认）、request（开启一个待回复 thread）、reply、verdict（结论并关闭 thread）。',
            },
            threadId: {
                type: 'string',
                description: '会话中继消息头里的 thread 值。发 request 时可不传（自动生成）；回复时必须传。回执未返回前也先用它回复，不要用 replyTo。',
            },
            replyTo: {
                type: 'string',
                description: '可选：被回复消息的 messageId（只有 request 的发送回执里才有）。与 threadId 二选一；回执未返回时请用 threadId。',
            },
            verdict: {
                type: 'string',
                enum: ['PASS', 'FAIL'],
                description: 'kind=verdict 时的结论；PASS/FAIL 都会关闭该 thread。',
            },
            awaitReplySeconds: {
                type: 'number',
                description: '仅 request 可用：若这么多秒内没有收到回复，就给请求方发一次 Schedule 提醒。',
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
                    threadId: { type: 'string' },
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
                kind: args.kind === 'note' || args.kind === 'request' || args.kind === 'reply' || args.kind === 'verdict'
                    ? args.kind
                    : undefined,
                threadId: typeof args.threadId === 'string' ? args.threadId : undefined,
                replyTo: typeof args.replyTo === 'string' ? args.replyTo : undefined,
                verdict: args.verdict === 'PASS' || args.verdict === 'FAIL' ? args.verdict : undefined,
                awaitReplySeconds: typeof args.awaitReplySeconds === 'number' ? args.awaitReplySeconds : undefined,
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
                ...(result.threadId === undefined ? {} : { threadId: result.threadId }),
            };
        },
    });
}
export function createSessionRelayPendingTool(service) {
    return defineTool({
        name: 'session_relay_pending',
        host: 'independent',
        description: '列出当前会话发出的、还没有收到回复的会话中继请求（request thread）。',
        parameters: {},
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    count: { type: 'number', required: true },
                    report: { type: 'string', required: true },
                },
            },
            render: (_args, value) => [
                { type: 'text', text: value.report },
            ],
        },
        execute(_args, exec) {
            const caller = exec.agent?.session;
            if (caller === undefined)
                throw new Error('session_relay_pending 必须由带会话的智能体调用');
            const items = service.pending(caller.id);
            const now = Date.now();
            const report = items.length === 0
                ? '没有待回复的中继请求。'
                : items
                    .map((thread, index) => {
                    const waited = Math.max(0, Math.round((now - thread.createdAt) / 1000));
                    return `${index + 1}. threadId=${thread.id} → ${thread.peerId}（pair: ${thread.pair}），已等待 ${waited} 秒：${thread.requestPreview}`;
                })
                    .join('\n');
            return { count: items.length, report };
        },
    });
}
export function createSessionRelayCreateDeveloperTool(createDeveloper) {
    return defineTool({
        name: 'session_relay_create_developer',
        host: 'independent',
        description: '以当前会话为评审会话，在同一个 Workspace 新建一个普通会话作为开发会话，并把两者加入 session-relay 配对。' +
            '可选 task 会作为新开发会话的第一条任务发送；新会话还会收到“你是本配对的开发会话”的说明。' +
            '只有在用户明确要求创建开发会话并配对时调用。',
        parameters: {
            name: {
                type: 'string',
                description: '可选：新开发会话的标题，也用作配对名；省略时用「开发 · <短ID>」。',
            },
            task: {
                type: 'string',
                description: '可选：给新开发会话的第一条任务说明。',
            },
            developerSessionId: {
                type: 'string',
                description: '可选：上次已创建但未配对成功的开发会话 ID。传入时不再新建，只补写配对。',
            },
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    reviewerSessionId: { type: 'string', required: true },
                    developerSessionId: { type: 'string', required: true },
                    title: { type: 'string', required: true },
                    pairName: { type: 'string', required: true },
                    promptSent: { type: 'boolean', required: true },
                    paired: { type: 'boolean', required: true },
                    note: { type: 'string' },
                },
            },
            render: (_args, value) => [
                {
                    type: 'text',
                    text: value.paired
                        ? `已创建开发会话 ${value.developerSessionId}（${value.title}），与评审会话 ${value.reviewerSessionId} 配对为「${value.pairName}」。` +
                            (value.promptSent ? ' 已发送初始任务。' : '') +
                            (value.note === undefined ? '' : ` ${value.note}`)
                        : `开发会话 ${value.developerSessionId} 已创建，但尚未配对。${value.note ?? ''}`,
                },
            ],
        },
        async execute(args, exec) {
            const callerSessionId = exec.agent?.session?.id;
            if (typeof callerSessionId !== 'string') {
                throw new Error('session_relay_create_developer 必须由带会话的智能体调用');
            }
            const result = await createDeveloper(callerSessionId, {
                name: typeof args?.name === 'string' ? args.name : undefined,
                task: typeof args?.task === 'string' ? args.task : undefined,
                developerSessionId: typeof args?.developerSessionId === 'string' ? args.developerSessionId : undefined,
                signal: exec.signal,
            });
            return {
                reviewerSessionId: result.reviewerSessionId,
                developerSessionId: result.developerSessionId,
                title: result.title,
                pairName: result.pairName,
                promptSent: result.promptSent,
                paired: result.paired,
                ...(result.note === undefined ? {} : { note: result.note }),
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