/** Ports (interfaces) the relay use-case layer depends on. Adapters live in src/adapters. */
import type { Delivery, DeliveryReceipt, Pair, Role, Route, SessionSendResult } from './types.js';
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
export interface Clock {
    now(): number;
}
