/** Adapter: PairDirectory over the volatile DSH plugin config. */
import { matchesFor, normalizePairs, pairedSessionIds, resolveRoute } from '../core/pairs.js'
import type { PairDirectory } from '../core/ports.js'
import type { Pair, Route } from '../core/types.js'

export class ConfigPairDirectory implements PairDirectory {
  private nextInstance = 1
  private readonly pairInstances = new Map<string, string>()

  constructor(private readonly readRaw: () => unknown) {}

  list(): Pair[] {
    const pairs = normalizePairs(this.readRaw())
    const seen = new Set<string>()
    const withInstances = pairs.map((pair) => {
      const signature = [
        pair.name,
        pair.project,
        pair.developerSessionId,
        pair.reviewerSessionId,
        String(pair.enabled),
      ].join('\u001f')
      seen.add(signature)
      let instanceId = this.pairInstances.get(signature)
      if (instanceId === undefined) {
        instanceId = `pair-instance-${this.nextInstance++}`
        this.pairInstances.set(signature, instanceId)
      }
      return { ...pair, instanceId }
    })
    // A signature that disappeared in this read is a removed pair. If the
    // same sessions are later paired again, they get a NEW instance.
    for (const signature of [...this.pairInstances.keys()]) {
      if (!seen.has(signature)) this.pairInstances.delete(signature)
    }
    return withInstances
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
