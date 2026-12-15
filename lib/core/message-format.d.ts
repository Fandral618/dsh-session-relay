/** Pure text builders for relayed messages (no DSH imports, unit-testable). */
import type { Delivery, MessageKind, Role, Verdict } from './types.js';
export interface RelayTextBlock {
    type: 'text';
    text: string;
}
export type DeliveryState = 'running' | 'idle' | 'cold' | 'queue' | 'schedule';
export declare function roleLabel(role: Role): string;
export declare function deliveryNote(delivery: Delivery, state: DeliveryState): string;
export interface RelayBlocksInput {
    delivery: Delivery;
    callerRole: Role;
    callerSessionId: string;
    pairName: string;
    hop: number;
    kind?: MessageKind;
    verdict?: Verdict;
    threadId?: string;
    replyTo?: string;
    note: string;
    body: string;
}
/**
 * Build the model-facing blocks. The first block names the sender and pair so
 * the recipient can reason about provenance even in transcripts that do not
 * render message sources.
 */
export declare function relayBlocks(input: RelayBlocksInput): RelayTextBlock[];
export declare function relayText(input: RelayBlocksInput): string;
