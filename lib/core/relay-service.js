/** RelayService: the use-case layer. It owns validation, routing, budgets, threads, and idempotency. */
import { randomUUID } from 'node:crypto';
import { RelayDeliveryUnknownError, RelayError } from './errors.js';
import { roleLabel } from './message-format.js';
export function chooseDelivery(delivery, wake, autoWake) {
    if (delivery !== undefined)
        return delivery;
    if (wake === false)
        return 'queue';
    if (wake === true)
        return 'auto';
    return autoWake ? 'auto' : 'queue';
}
function inferKind(input, threads) {
    if (input.kind !== undefined)
        return input.kind;
    if (input.verdict !== undefined)
        return 'verdict';
    if (input.replyTo !== undefined)
        return 'reply';
    if (input.threadId !== undefined)
        return threads.get(input.threadId) === undefined ? 'request' : 'reply';
    if (input.awaitReplySeconds !== undefined)
        return 'request';
    return 'note';
}
function pairCoversThread(pair, requesterSessionId, peerId, pairInstanceId) {
    const endpointsMatch = (pair.developerSessionId === requesterSessionId && pair.reviewerSessionId === peerId) ||
        (pair.developerSessionId === peerId && pair.reviewerSessionId === requesterSessionId);
    return endpointsMatch && (pairInstanceId === undefined || pair.instanceId === pairInstanceId);
}
export class RelayService {
    deps;
    inFlight = new Map();
    constructor(deps) {
        this.deps = deps;
    }
    now() {
        return this.deps.clock?.now() ?? Date.now();
    }
    async send(input) {
        if (input.idempotencyKey === undefined)
            return this.sendOnce(input);
        const key = `session-send:${input.idempotencyKey}`;
        const prior = this.deps.journal.recall(key);
        if (prior !== undefined)
            return prior;
        const running = this.inFlight.get(key);
        if (running !== undefined)
            return running;
        const pending = this.sendOnce(input);
        this.inFlight.set(key, pending);
        try {
            return await pending;
        }
        finally {
            if (this.inFlight.get(key) === pending)
                this.inFlight.delete(key);
        }
    }
    async sendOnce(input) {
        const { pairs, transport, budgets, journal, limits, threads, reminders } = this.deps;
        const bodyText = input.text.trim();
        if (bodyText.length === 0) {
            throw new RelayError('SESSION_RELAY_EMPTY_MESSAGE', '消息正文不能只由空白字符组成');
        }
        const current = limits();
        if (bodyText.length > current.maxTextLength) {
            throw new RelayError('SESSION_RELAY_MESSAGE_TOO_LONG', `消息正文超过 ${current.maxTextLength} 字符上限`);
        }
        const delivery = chooseDelivery(input.delivery, input.wake, current.autoWake);
        const hop = input.hop !== undefined && Number.isInteger(input.hop) && input.hop > 0 ? input.hop : 1;
        if (delivery !== 'queue' && hop > current.maxHops) {
            throw new RelayError('SESSION_RELAY_MAX_HOPS', `会话中继的链式 hop=${hop} 超过 maxHops=${current.maxHops}，停止自动唤醒；如需继续请改用 delivery=queue`);
        }
        const kind = inferKind(input, threads);
        if (input.verdict !== undefined && kind !== 'verdict') {
            throw new RelayError('SESSION_RELAY_INVALID_MESSAGE', 'verdict 只能和 kind=verdict 一起使用');
        }
        if (kind === 'verdict' && input.verdict === undefined) {
            throw new RelayError('SESSION_RELAY_INVALID_MESSAGE', 'kind=verdict 时必须传 verdict（PASS 或 FAIL）');
        }
        let waitSeconds;
        if (input.awaitReplySeconds !== undefined) {
            if (!Number.isFinite(input.awaitReplySeconds) || input.awaitReplySeconds <= 0) {
                throw new RelayError('SESSION_RELAY_INVALID_MESSAGE', 'awaitReplySeconds 必须是正数');
            }
            if (kind !== 'request') {
                throw new RelayError('SESSION_RELAY_INVALID_MESSAGE', 'awaitReplySeconds 只能用于 kind=request');
            }
            waitSeconds = Math.max(1, Math.floor(input.awaitReplySeconds));
        }
        let thread;
        let threadId = input.threadId;
        const replyTo = input.replyTo;
        let callerRole;
        let peerRole;
        let peerId;
        let pairName;
        let openingThread;
        if (kind === 'request' || kind === 'note') {
            const route = pairs.resolve(input.callerSessionId, input.pairHint);
            callerRole = route.callerRole;
            peerRole = route.peerRole;
            peerId = route.peerId;
            pairName = route.pair.name;
            if (kind === 'request') {
                if (replyTo !== undefined) {
                    throw new RelayError('SESSION_RELAY_INVALID_MESSAGE', 'request 不能带 replyTo；它开启一个新 thread');
                }
                threadId = input.threadId ?? `relay-${randomUUID()}`;
                if (threads.get(threadId) !== undefined) {
                    throw new RelayError('SESSION_RELAY_THREAD_EXISTS', `thread ${threadId} 已存在，请换一个 threadId`);
                }
                openingThread = {
                    id: threadId,
                    pair: pairName,
                    pairInstanceId: route.pair.instanceId,
                    requesterSessionId: input.callerSessionId,
                    requesterRole: callerRole,
                    peerId,
                    requestMessageId: '',
                    requestPreview: bodyText.slice(0, 200),
                    createdAt: this.now(),
                    status: 'opening',
                    replyMessageIds: [],
                };
            }
        }
        else {
            if (threadId !== undefined)
                thread = threads.get(threadId);
            if (thread === undefined && replyTo !== undefined)
                thread = threads.findByMessage(replyTo);
            if (thread === undefined) {
                throw new RelayError('SESSION_RELAY_THREAD_NOT_FOUND', '找不到要回复的 thread；请传 threadId（回执未返回时用消息头里的 threadId），或回执返回后传 replyTo=原请求的 messageId。');
            }
            if (threadId !== undefined && thread.id !== threadId) {
                throw new RelayError('SESSION_RELAY_THREAD_NOT_FOUND', `threadId 与 replyTo 不属于同一个 thread`);
            }
            if (thread.peerId !== input.callerSessionId) {
                throw new RelayError('SESSION_RELAY_THREAD_DIRECTION', '只有收到请求的对端会话可以回复这个 thread。');
            }
            const threadRequester = thread.requesterSessionId;
            const threadPeer = thread.peerId;
            const threadPairInstanceId = thread.pairInstanceId;
            const pairStillActive = pairs
                .matches(threadRequester)
                .some((pair) => pairCoversThread(pair, threadRequester, threadPeer, threadPairInstanceId));
            if (!pairStillActive) {
                throw new RelayError('SESSION_RELAY_PAIR_REMOVED', `thread ${thread.id} 所属的配对已解除；旧 thread 不再接受回复，请重新配对并发起新请求。`);
            }
            if (thread.status === 'closed') {
                throw new RelayError('SESSION_RELAY_THREAD_CLOSED', `thread ${thread.id} 已结束；请新开一个 request。`);
            }
            if (thread.verdictPending === true) {
                throw new RelayError('SESSION_RELAY_THREAD_BUSY', `thread ${thread.id} 正在提交结论，请稍后再试。`);
            }
            // 'opening' is the request that created this thread still awaiting its
            // transport receipt: a fast recipient may already be replying to it.
            // A request whose delivery confirmation is uncertain can still be
            // proven received by a valid reply from its intended peer.
            const requestUncertain = thread.status === 'uncertain' && thread.deliveryUncertainty === 'request';
            if (thread.status !== 'open' && thread.status !== 'opening' && !requestUncertain) {
                throw new RelayError('SESSION_RELAY_THREAD_BUSY', `thread ${thread.id} 正在处理另一个回复或结论（状态：${thread.status}），请稍后再试。`);
            }
            if (replyTo !== undefined &&
                thread.requestMessageId !== '' &&
                replyTo !== thread.requestMessageId &&
                !thread.replyMessageIds.includes(replyTo)) {
                throw new RelayError('SESSION_RELAY_THREAD_NOT_FOUND', 'replyTo 不属于这个 thread。');
            }
            callerRole = thread.requesterRole === 'developer' ? 'reviewer' : 'developer';
            peerRole = thread.requesterRole;
            peerId = thread.requesterSessionId;
            pairName = thread.pair;
            // pairHint may only confirm the thread's own pair; it cannot reroute a reply.
            if (input.pairHint !== undefined) {
                const hinted = pairs.resolve(input.callerSessionId, input.pairHint);
                if (hinted.peerId !== peerId || hinted.callerRole !== callerRole) {
                    throw new RelayError('SESSION_RELAY_THREAD_PAIR_MISMATCH', `pair 参数指向的不是这个 thread 的配对；thread ${thread.id} 固定回到 ${peerId}。`);
                }
            }
            threadId = thread.id;
        }
        if (this.deps.workspace !== undefined &&
            !this.deps.workspace.sameWorkspace(input.callerSessionId, peerId)) {
            throw new RelayError('SESSION_RELAY_CROSS_WORKSPACE', '会话中继只允许同一工作区内的会话配对；这两个会话不在同一个 Workspace。');
        }
        if (input.to !== undefined && input.to !== peerRole) {
            throw new RelayError('SESSION_RELAY_DIRECTION_MISMATCH', `方向不匹配：本对 "${pairName}" 里你是${roleLabel(callerRole)}，` +
                `对端是${roleLabel(peerRole)}；请省略 to。`);
        }
        const idempotencyKey = input.idempotencyKey === undefined ? undefined : `session-send:${input.idempotencyKey}`;
        if (current.budgetEnabled) {
            if (!budgets.messages.canTake(input.callerSessionId)) {
                throw new RelayError('SESSION_RELAY_RATE_LIMITED', `已触发 session_send 频率限制（${current.maxPerHour} 条/小时）`);
            }
            if (delivery !== 'queue' && !budgets.wakes.canTake(pairName)) {
                throw new RelayError('SESSION_RELAY_WAKE_BUDGET_EXHAUSTED', `自动唤醒预算已用完（${current.maxAutoWakePerHour} 条/小时）；改用 delivery=queue 追加，或等窗口重置`);
            }
        }
        // Commit the claim only after all synchronous validation has passed, but
        // before the first await: a fast recipient can reply before deliver() returns.
        if (thread !== undefined && kind === 'verdict')
            thread.verdictPending = true;
        if (openingThread !== undefined)
            threads.create(openingThread);
        let receipt;
        try {
            receipt = await transport.deliver({
                delivery,
                callerSessionId: input.callerSessionId,
                callerRole,
                peerRole,
                pairName,
                peerId,
                text: bodyText,
                hop,
                kind,
                verdict: kind === 'verdict' ? input.verdict : undefined,
                threadId,
                replyTo,
                signal: input.signal,
            });
        }
        catch (error) {
            if (error instanceof RelayDeliveryUnknownError) {
                if (openingThread !== undefined && openingThread.status === 'opening') {
                    openingThread.status = 'uncertain';
                    openingThread.deliveryUncertainty = 'request';
                    if (error.messageId !== undefined)
                        openingThread.requestMessageId = error.messageId;
                }
                if (thread !== undefined && kind === 'verdict' && thread.verdictPending === true) {
                    thread.verdictPending = false;
                    thread.status = 'uncertain';
                    thread.deliveryUncertainty = 'verdict';
                }
                const uncertain = {
                    outcome: 'uncertain',
                    delivered: 'uncertain',
                    direction: peerRole,
                    pair: pairName,
                    targetSessionId: peerId,
                    callerSessionId: input.callerSessionId,
                    ref: error.messageId ?? 'unknown',
                    note: '投递结果不确定：消息可能已进入接收方收件箱。不要重发；请用 messageId 核对。',
                };
                if (error.messageId !== undefined)
                    uncertain.messageId = error.messageId;
                if (threadId !== undefined)
                    uncertain.threadId = threadId;
                if (idempotencyKey !== undefined)
                    journal.remember(idempotencyKey, uncertain);
                return uncertain;
            }
            if (openingThread !== undefined && threadId !== undefined)
                threads.remove(threadId);
            if (thread !== undefined && kind === 'verdict')
                thread.verdictPending = false;
            throw error;
        }
        const result = {
            ...receipt,
            delivered: receipt.outcome,
            direction: peerRole,
            pair: pairName,
            targetSessionId: peerId,
            callerSessionId: input.callerSessionId,
        };
        const sentMessageId = receipt.messageId ?? receipt.ref;
        if (kind === 'request' && threadId !== undefined) {
            if (openingThread !== undefined) {
                openingThread.requestMessageId = sentMessageId;
                // A reply may already have closed it; a verdict may still be in flight.
                if (openingThread.status === 'opening')
                    openingThread.status = 'open';
            }
            result.threadId = threadId;
            if (waitSeconds !== undefined && reminders !== undefined) {
                try {
                    const taskId = await reminders.schedule({
                        sessionId: input.callerSessionId,
                        afterSeconds: waitSeconds,
                        title: `会话中继：等待 ${peerId} 回复（${pairName}）`,
                        prompt: `[session-relay 提醒] 你发给 ${peerId} 的请求（threadId: ${threadId}）` +
                            `在 ${waitSeconds} 秒内没有收到回复。可以用 session_relay_pending 查看。`,
                    });
                    if (taskId !== undefined) {
                        // A reply/verdict may have arrived while schedule() was pending.
                        // Its cancel path could not see this task id yet, so re-check now.
                        const latest = threads.get(threadId);
                        if (latest !== undefined && latest.status === 'open' && latest.replyMessageIds.length === 0) {
                            threads.setReminder(threadId, taskId);
                        }
                        else {
                            try {
                                await reminders.cancel(taskId);
                            }
                            catch {
                                // Best effort: the thread is already answered/closed.
                            }
                        }
                    }
                }
                catch {
                    result.note = `${result.note}；回复提醒创建失败`;
                }
            }
        }
        else if ((kind === 'reply' || kind === 'verdict') && thread !== undefined) {
            result.threadId = thread.id;
            threads.addReply(thread.id, sentMessageId);
            if (kind === 'verdict' && input.verdict !== undefined) {
                threads.close(thread.id, input.verdict);
                thread.verdictPending = false;
                delete thread.deliveryUncertainty;
            }
            else if (kind === 'reply' &&
                thread.status === 'uncertain' &&
                thread.deliveryUncertainty === 'request') {
                // A valid peer reply proves the uncertain request was delivered.
                thread.status = 'open';
                delete thread.deliveryUncertainty;
            }
            if (thread.reminderTaskId !== undefined) {
                try {
                    await reminders?.cancel(thread.reminderTaskId);
                }
                catch {
                    // The reminder simply remains; a late notice is harmless.
                }
                threads.setReminder(thread.id, undefined);
            }
        }
        // Record only successful deliveries: a failed delivery does not consume quota.
        if (current.budgetEnabled) {
            budgets.messages.record(input.callerSessionId);
            if (delivery !== 'queue')
                budgets.wakes.record(pairName);
        }
        if (idempotencyKey !== undefined)
            journal.remember(idempotencyKey, result);
        return result;
    }
    /** Open request threads this session sent that have no reply yet. */
    pending(callerSessionId) {
        const activePairs = this.deps.pairs.matches(callerSessionId);
        return this.deps.threads
            .listForRequester(callerSessionId)
            .filter((thread) => {
            const stillPaired = activePairs.some((pair) => pairCoversThread(pair, thread.requesterSessionId, thread.peerId, thread.pairInstanceId));
            const open = thread.status === 'open' ||
                (thread.status === 'uncertain' && thread.deliveryUncertainty === 'request');
            return stillPaired && open && thread.replyMessageIds.length === 0;
        });
    }
}
//# sourceMappingURL=relay-service.js.map