/** Adapter: RelayTransport backed by the DSH Session controller, Agent, and Schedule services. */
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { RelayDeliveryUnknownError, RelayError } from '../core/errors.js';
import { deliveryNote, relayBlocks, relayText } from '../core/message-format.js';
/** Stop waiting on shared work at cancellation; the shared operation keeps its owner. */
export async function untilAborted(operation, signal) {
    signal.throwIfAborted();
    const aborted = Promise.withResolvers();
    const onAbort = () => aborted.reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    try {
        return await Promise.race([operation, aborted.promise]);
    }
    finally {
        signal.removeEventListener('abort', onAbort);
    }
}
export class DshRelayTransport {
    ctx;
    constructor(ctx) {
        this.ctx = ctx;
    }
    assertUnarchived(sessionId) {
        const archived = this.ctx.workspaceRegistry?.archivedSessionIds;
        if (Array.isArray(archived) && archived.includes(sessionId)) {
            throw new RelayError('SESSION_RELAY_TARGET_ARCHIVED', `会话 ${sessionId} 已归档；请先取消归档再发送。`);
        }
    }
    asUserMessage(blocks, callerSessionId) {
        return createUserMessage({
            content: blocks,
            // The same merge-extensible source the official session_send_message uses:
            // recipients and UI can tell a relay message from human input.
            source: { kind: 'agent-message', form: 'relay', senderSessionId: callerSessionId },
        });
    }
    async deliver(input) {
        const { callerSessionId, callerRole, pairName, peerId, text, delivery, hop, kind, verdict, threadId, replyTo, signal, } = input;
        this.assertUnarchived(peerId);
        if (delivery === 'schedule') {
            const note = deliveryNote('schedule', 'schedule');
            const prompt = relayText({
                delivery,
                callerRole,
                callerSessionId,
                pairName,
                hop,
                kind,
                verdict,
                threadId,
                replyTo,
                note,
                body: text,
            });
            const task = await this.ctx.schedule.create({
                title: `中继 ${callerRole === 'developer' ? '开发→评审' : '评审→开发'}（${pairName}）`,
                prompt,
                timing: { kind: 'after', after_seconds: 1 },
                target: { kind: 'session', sessionId: peerId },
            }, callerSessionId, signal);
            const taskId = task?.id ?? task?.record?.id ?? 'unknown';
            return {
                outcome: 'scheduled',
                ref: String(taskId),
                note: '已创建一次性 Schedule 任务，对端稍后会开一个回合',
            };
        }
        const wasLive = this.ctx.agents.get(peerId) !== undefined;
        const found = await untilAborted(this.ctx.sessionController.resolveAgent(peerId), signal);
        if ('error' in found) {
            if (found.error.code === 'session/agent-busy') {
                throw new RelayError('SESSION_RELAY_TARGET_UNAVAILABLE', `会话 ${peerId} 当前不可用（可能是 subagent 会话或正忙）：${found.error.message ?? ''}`, { cause: found.error });
            }
            throw found.error;
        }
        signal.throwIfAborted();
        this.assertUnarchived(peerId);
        const agent = found.agent;
        if (delivery === 'queue') {
            const note = deliveryNote('queue', 'queue');
            const message = this.asUserMessage(relayBlocks({
                delivery,
                callerRole,
                callerSessionId,
                pairName,
                hop,
                kind,
                verdict,
                threadId,
                replyTo,
                note,
                body: text,
            }), callerSessionId);
            agent.send(message, 'next-turn', false);
            const messageId = message.id;
            try {
                await this.ctx.sessions.flush(agent.session);
            }
            catch (error) {
                throw new RelayDeliveryUnknownError('SESSION_RELAY_DELIVERY_UNKNOWN', `消息 ${messageId} 已交给会话 ${peerId} 的收件箱，但持久化确认失败；可能已入队，不要盲重发，请用 messageId 核对。`, messageId, { cause: error });
            }
            return {
                outcome: 'queued',
                messageId,
                ref: messageId,
                note: '已排队到下一回合，未启动新回合',
            };
        }
        const running = agent.status === 'running';
        const state = running ? 'running' : wasLive ? 'idle' : 'cold';
        const note = deliveryNote('auto', state);
        const message = this.asUserMessage(relayBlocks({
            delivery,
            callerRole,
            callerSessionId,
            pairName,
            hop,
            kind,
            verdict,
            threadId,
            replyTo,
            note,
            body: text,
        }), callerSessionId);
        if (running)
            agent.steer(message);
        else
            agent.followup(message);
        const messageId = message.id;
        try {
            await this.ctx.sessions.flush(agent.session);
        }
        catch (error) {
            throw new RelayDeliveryUnknownError('SESSION_RELAY_DELIVERY_UNKNOWN', `消息 ${messageId} 已交给会话 ${peerId} 的收件箱，但持久化确认失败；可能已入队，不要盲重发，请用 messageId 核对。`, messageId, { cause: error });
        }
        return {
            outcome: running ? 'steered' : wasLive ? 'woken' : 'woken-cold',
            messageId,
            ref: messageId,
            note: running
                ? '已插队到对端的下一个 step（不打断当前工具调用）'
                : wasLive
                    ? '已唤醒对端开新回合'
                    : '已恢复并唤醒冷会话',
        };
    }
}
//# sourceMappingURL=dsh-transport.js.map