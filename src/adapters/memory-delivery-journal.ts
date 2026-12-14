/** Adapter: bounded in-memory idempotency journal for successful sends. */
import type { DeliveryJournal } from '../core/ports.js'
import type { SessionSendResult } from '../core/types.js'

export class MemoryDeliveryJournal implements DeliveryJournal {
  private readonly entries = new Map<string, SessionSendResult>()
  private readonly order: string[] = []

  constructor(private readonly maxEntries = 200) {}

  recall(key: string): SessionSendResult | undefined {
    return this.entries.get(key)
  }

  remember(key: string, result: SessionSendResult): void {
    if (!this.entries.has(key)) this.order.push(key)
    this.entries.set(key, result)
    while (this.order.length > this.maxEntries) {
      const oldest = this.order.shift()
      if (oldest !== undefined) this.entries.delete(oldest)
    }
  }
}
