/**
 * In-memory sliding-window budget used to stop runaway relay loops.
 * The limit getter is read on every call, so volatile config changes apply
 * immediately. A persistent store can replace this behind BudgetWindow.
 */
import type { BudgetWindow, Clock } from './ports.js';
export declare class SlidingWindowBudget implements BudgetWindow {
    private readonly getLimit;
    private readonly windowMs;
    private readonly clock;
    private readonly events;
    constructor(getLimit: () => number, windowMs: number, clock?: Clock);
    private recent;
    canTake(key: string): boolean;
    record(key: string): void;
    remaining(key: string): number;
}
