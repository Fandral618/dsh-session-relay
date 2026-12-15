export class MemoryThreadLedger {
    threads = new Map();
    create(thread) {
        this.threads.set(thread.id, thread);
    }
    remove(threadId) {
        this.threads.delete(threadId);
    }
    get(threadId) {
        return this.threads.get(threadId);
    }
    findByMessage(messageId) {
        for (const thread of this.threads.values()) {
            if (thread.requestMessageId === messageId || thread.replyMessageIds.includes(messageId)) {
                return thread;
            }
        }
        return undefined;
    }
    listForRequester(sessionId) {
        return [...this.threads.values()]
            .filter((thread) => thread.requesterSessionId === sessionId)
            .sort((left, right) => right.createdAt - left.createdAt);
    }
    addReply(threadId, messageId) {
        const thread = this.threads.get(threadId);
        if (thread !== undefined)
            thread.replyMessageIds.push(messageId);
    }
    close(threadId, verdict) {
        const thread = this.threads.get(threadId);
        if (thread === undefined)
            return;
        thread.status = 'closed';
        thread.verdict = verdict;
    }
    setReminder(threadId, taskId) {
        const thread = this.threads.get(threadId);
        if (thread === undefined)
            return;
        if (taskId === undefined)
            delete thread.reminderTaskId;
        else
            thread.reminderTaskId = taskId;
    }
}
//# sourceMappingURL=memory-thread-ledger.js.map