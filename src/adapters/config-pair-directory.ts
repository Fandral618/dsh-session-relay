/** Adapter: PairDirectory over the volatile DSH plugin config. */
import { matchesFor, normalizePairs, pairedSessionIds, resolveRoute } from '../core/pairs.js'
import type { PairDirectory } from '../core/ports.js'
import type { Pair, Route } from '../core/types.js'

export class ConfigPairDirectory implements PairDirectory {
  constructor(private readonly readRaw: () => unknown) {}

  list(): Pair[] {
    return normalizePairs(this.readRaw())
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
