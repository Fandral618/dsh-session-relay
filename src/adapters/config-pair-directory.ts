/** Adapter: PairDirectory over the volatile DSH plugin config. */
import { matchesFor, normalizePairs, pairedSessionIds, resolveRoute } from '../core/pairs.js'
import type { PairDirectory } from '../core/ports.js'
import type { Pair, Route } from '../core/types.js'

export class ConfigPairDirectory implements PairDirectory {
  private nextInstance = 1
  private readonly pairInstances = new WeakMap<object, string>()

  constructor(private readonly readRaw: () => unknown) {}

  list(): Pair[] {
    const raw = this.readRaw()
    const rawItems = Array.isArray(raw) ? raw : []
    return normalizePairs(raw).map((pair) => {
      const rawItem: unknown = rawItems[pair.index - 1]
      let instanceId =
        typeof rawItem === 'object' && rawItem !== null ? this.pairInstances.get(rawItem) : undefined
      if (instanceId === undefined) {
        instanceId = `pair-instance-${this.nextInstance++}`
        if (typeof rawItem === 'object' && rawItem !== null) this.pairInstances.set(rawItem, instanceId)
      }
      return { ...pair, instanceId }
    })
  }

  matches(sessionId: string): Pair[] {
    return matchesFor(this.list(), sessionId)
  }

  isPaired(sessionId: string): boolean {
    return this.matches(sessionId).length > 0
  }

  ids(): ReadonlySet<string> {
    return pairedSessionIds(this.list())
  }

  resolve(callerSessionId: string, hint?: string): Route {
    return resolveRoute(this.list(), callerSessionId, hint)
  }
}
