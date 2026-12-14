import type { BudgetStore, DeliveryJournal, PairDirectory, RelayTransport } from './ports.js';
import type { Delivery, Limits, Role, SessionSendResult } from './types.js';
export interface RelayServiceOptions {
    pairs: PairDirectory;
    transport: RelayTransport;
    budgets: BudgetStore;
    journal: DeliveryJournal;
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
    signal: AbortSignal;
    /** Stable key (tool call id) used to make a retried call idempotent. */
    idempotencyKey?: string;
}
export declare function chooseDelivery(delivery: Delivery | undefined, wake: boolean | undefined, autoWake: boolean): Delivery;
export declare class RelayService {
    private readonly deps;
    constructor(deps: RelayServiceOptions);
    send(input: SessionSendInput): Promise<SessionSendResult>;
}
