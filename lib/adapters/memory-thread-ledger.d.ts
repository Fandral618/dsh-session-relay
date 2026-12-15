/** Adapter: bounded in-memory thread ledger for 0.4 reply/verdict semantics. */
import type { ThreadLedger } from '../core/ports.js';
import type { ThreadRecord, Verdict } from '../core/types.js';
export declare class MemoryThreadLedger implements ThreadLedger {
    private readonly threads;
    create(thread: ThreadRecord): void;
    remove(threadId: string): void;
    get(threadId: string): ThreadRecord | undefined;
    findByMessage(messageId: string): ThreadRecord | undefined;
    listForRequester(sessionId: string): ThreadRecord[];
    addReply(threadId: string, messageId: string): void;
    close(threadId: string, verdict: Verdict): void;
    setReminder(threadId: string, taskId: string | undefined): void;
}
