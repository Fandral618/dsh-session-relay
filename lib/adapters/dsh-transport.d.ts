import type { DeliveryRequest, RelayTransport } from '../core/ports.js';
import type { DeliveryReceipt } from '../core/types.js';
import type { RelayContext } from '../dsh-context.js';
/** Stop waiting on shared work at cancellation; the shared operation keeps its owner. */
export declare function untilAborted<T>(operation: Promise<T>, signal: AbortSignal): Promise<T>;
export declare class DshRelayTransport implements RelayTransport {
    private readonly ctx;
    constructor(ctx: RelayContext);
    private assertUnarchived;
    private asUserMessage;
    deliver(input: DeliveryRequest): Promise<DeliveryReceipt>;
}
