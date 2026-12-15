/** Adapter: PairDirectory over the volatile DSH plugin config. */
import { matchesFor, normalizePairs, pairedSessionIds, resolveRoute } from '../core/pairs.js';
export class ConfigPairDirectory {
    readRaw;
    nextInstance = 1;
    pairInstances = new WeakMap();
    constructor(readRaw) {
        this.readRaw = readRaw;
    }
    list() {
        const raw = this.readRaw();
        const rawItems = Array.isArray(raw) ? raw : [];
        return normalizePairs(raw).map((pair) => {
            const rawItem = rawItems[pair.index - 1];
            let instanceId = typeof rawItem === 'object' && rawItem !== null ? this.pairInstances.get(rawItem) : undefined;
            if (instanceId === undefined) {
                instanceId = `pair-instance-${this.nextInstance++}`;
                if (typeof rawItem === 'object' && rawItem !== null)
                    this.pairInstances.set(rawItem, instanceId);
            }
            return { ...pair, instanceId };
        });
    }
    matches(sessionId) {
        return matchesFor(this.list(), sessionId);
    }
    isPaired(sessionId) {
        return this.matches(sessionId).length > 0;
    }
    ids() {
        return pairedSessionIds(this.list());
    }
    resolve(callerSessionId, hint) {
        return resolveRoute(this.list(), callerSessionId, hint);
    }
}
//# sourceMappingURL=config-pair-directory.js.map