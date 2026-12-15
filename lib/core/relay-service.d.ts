import type { BudgetStore, DeliveryJournal, PairDirectory, RelayTransport, ReminderScheduler, ThreadLedger, WorkspacePolicy } from './ports.js';
import type { Delivery, Limits, MessageKind, Role, SessionSendResult, ThreadRecord, Verdict } from './types.js';
export interface RelayServiceOptions {
    pairs: PairDirectory;
    transport: RelayTransport;
    budgets: BudgetStore;
    journal: DeliveryJournal;
    threads: ThreadLedger;
    reminders?: ReminderScheduler;
    workspace?: WorkspacePolicy;
    clock?: {
        now(): number;
    };
    limits: () => Limits;
}
export interface SessionSendInput {
    callerSessionId: string;
    text: string;
    pairHint?: string;
    to?: Role;
    delivery?: Delivery;
    wake?: boolean;
    /** Chain depth carried from the relay message header (default 1). */
    hop?: number;
    /** Message envelope: note (default), request, reply, or verdict. */
    kind?: MessageKind;
    threadId?: string;
    replyTo?: string;
    verdict?: Verdict;
    awaitReplySeconds?: number;
    signal: AbortSignal;
    /** Stable key (tool call id) used to make a retried call idempotent. */
    idempotencyKey?: string;
}
export declare function chooseDelivery(delivery: Delivery | undefined, wake: boolean | undefined, autoWake: boolean): Delivery;
export declare class RelayService {
    private readonly deps;
    private readonly inFlight;
    constructor(deps: RelayServiceOptions);
    private now;
    send(input: SessionSendInput): Promise<SessionSendResult>;
    private sendOnce;
    /** Open request threads this session sent that have no reply yet. */
    pending(callerSessionId: string): ThreadRecord[];
}
