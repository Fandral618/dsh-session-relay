/** Adapter: bounded in-memory idempotency journal for successful sends. */
import type { DeliveryJournal } from '../core/ports.js';
import type { SessionSendResult } from '../core/types.js';
export declare class MemoryDeliveryJournal implements DeliveryJournal {
    private readonly maxEntries;
    private readonly entries;
    private readonly order;
    constructor(maxEntries?: number);
    recall(key: string): SessionSendResult | undefined;
    remember(key: string, result: SessionSendResult): void;
}
