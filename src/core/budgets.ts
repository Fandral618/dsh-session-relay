/**
 * In-memory sliding-window budget used to stop runaway relay loops.
 * The limit getter is read on every call, so volatile config changes apply
 * immediately. A persistent store can replace this behind BudgetWindow.
 */
import type { BudgetWindow, Clock } from './ports.js'

const systemClock: Clock = { now: () => Date.now() }

export class SlidingWindowBudget implements BudgetWindow {
  private readonly events = new Map<string, number[]>()

  constructor(
    private readonly getLimit: () => number,
    private readonly windowMs: number,
    private readonly clock: Clock = systemClock,
  ) {}

  private recent(key: string): number[] {
    const cutoff = this.clock.now() - this.windowMs
    const recent = (this.events.get(key) ?? []).filter((time) => time > cutoff)
    this.events.set(key, recent)
    return recent
  }

  canTake(key: string): boolean {
    const limit = Math.max(1, Math.floor(Number(this.getLimit()) || 0))
    return this.recent(key).length < limit
  }

  record(key: string): void {
    this.recent(key).push(this.clock.now())
  }

  remaining(key: string): number {
    const limit = Math.max(1, Math.floor(Number(this.getLimit()) || 0))
    return Math.max(0, limit - this.recent(key).length)
  }
}
