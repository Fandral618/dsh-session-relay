/** Shared value types for the relay core. */
export type Role = 'developer' | 'reviewer';
export type Delivery = 'auto' | 'queue' | 'schedule';
export type MessageKind = 'note' | 'request' | 'reply' | 'verdict';
export type Verdict = 'PASS' | 'FAIL';
export interface Pair {
    /** 1-based position in the configured pairs array (kept stable for hints). */
    index: number;
    name: string;
    project: string;
    developerSessionId: string;
    reviewerSessionId: string;
    enabled: boolean;
    /** Identity of this pairing instance in the current ConfigPairDirectory. */
    instanceId?: string;
}
export interface Route {
    pair: Pair;
    callerRole: Role;
    peerRole: Role;
    peerId: string;
}
export interface Limits {
    budgetEnabled: boolean;
    maxPerHour: number;
    maxTextLength: number;
    autoWake: boolean;
    maxAutoWakePerHour: number;
    maxHops: number;
}
/** Receipt one transport delivery returns to the service. */
export interface DeliveryReceipt {
    outcome: string;
    messageId?: string;
    ref: string;
    note: string;
}
/** Final result returned by RelayService.send(). */
export interface SessionSendResult extends DeliveryReceipt {
    delivered: string;
    direction: Role;
    pair: string;
    targetSessionId: string;
    callerSessionId: string;
    threadId?: string;
}
export interface ThreadRecord {
    id: string;
    pair: string;
    /** Pair instance captured when the request was created (distinguishes remove+re-add). */
    pairInstanceId?: string;
    requesterSessionId: string;
    requesterRole: Role;
    peerId: string;
    requestMessageId: string;
    requestPreview: string;
    createdAt: number;
    status: 'opening' | 'open' | 'closed' | 'uncertain' | 'failed';
    /** True only while one verdict is awaiting its transport result. */
    verdictPending?: boolean;
    /** Which delivery outcome is still unknown; a request can be proven by a valid reply. */
    deliveryUncertainty?: 'request' | 'verdict';
    verdict?: Verdict;
    replyMessageIds: string[];
    reminderTaskId?: string;
}
