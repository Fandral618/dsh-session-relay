/** Ports (interfaces) the relay use-case layer depends on. Adapters live in src/adapters. */
import type { Delivery, DeliveryReceipt, MessageKind, Pair, Role, Route, SessionSendResult, ThreadRecord, Verdict } from './types.js';
export interface PairDirectory {
    list(): Pair[];
    matches(sessionId: string): Pair[];
    isPaired(sessionId: string): boolean;
    ids(): ReadonlySet<string>;
    resolve(callerSessionId: string, hint?: string): Route;
}
export interface DeliveryRequest {
    delivery: Delivery;
    callerSessionId: string;
    callerRole: Role;
    peerRole: Role;
    pairName: string;
    peerId: string;
    text: string;
    hop: number;
    kind: MessageKind;
    verdict?: Verdict;
    threadId?: string;
    replyTo?: string;
    signal: AbortSignal;
}
export interface RelayTransport {
    deliver(request: DeliveryRequest): Promise<DeliveryReceipt>;
}
export interface BudgetWindow {
    canTake(key: string): boolean;
    record(key: string): void;
    remaining(key: string): number;
}
export interface BudgetStore {
    readonly messages: BudgetWindow;
    readonly wakes: BudgetWindow;
}
export interface DeliveryJournal {
    recall(key: string): SessionSendResult | undefined;
    remember(key: string, result: SessionSendResult): void;
}
export interface ThreadLedger {
    create(thread: ThreadRecord): void;
    remove(threadId: string): void;
    get(threadId: string): ThreadRecord | undefined;
    findByMessage(messageId: string): ThreadRecord | undefined;
    listForRequester(sessionId: string): ThreadRecord[];
    addReply(threadId: string, messageId: string): void;
    close(threadId: string, verdict: Verdict): void;
    setReminder(threadId: string, taskId: string | undefined): void;
}
export interface ReminderRequest {
    sessionId: string;
    afterSeconds: number;
    title: string;
    prompt: string;
}
export interface ReminderScheduler {
    schedule(request: ReminderRequest): Promise<string | undefined>;
    cancel(taskId: string): Promise<void>;
}
export interface WorkspacePolicy {
    sameWorkspace(leftSessionId: string, rightSessionId: string): boolean;
}
export interface Clock {
    now(): number;
}
