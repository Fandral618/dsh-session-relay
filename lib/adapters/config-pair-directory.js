/** Adapter: PairDirectory over the volatile DSH plugin config. */
import { matchesFor, normalizePairs, pairedSessionIds, resolveRoute } from '../core/pairs.js';
export class ConfigPairDirectory {
    readRaw;
    nextInstance = 1;
    pairInstances = new Map();
    constructor(readRaw) {
        this.readRaw = readRaw;
    }
    list() {
        const pairs = normalizePairs(this.readRaw());
        const seen = new Set();
        const withInstances = pairs.map((pair) => {
            const signature = [
                pair.name,
                pair.project,
                pair.developerSessionId,
                pair.reviewerSessionId,
                String(pair.enabled),
            ].join('\u001f');
            seen.add(signature);
            let instanceId = this.pairInstances.get(signature);
            if (instanceId === undefined) {
                instanceId = `pair-instance-${this.nextInstance++}`;
                this.pairInstances.set(signature, instanceId);
            }
            return { ...pair, instanceId };
        });
        // A signature that disappeared in this read is a removed pair. If the
        // same sessions are later paired again, they get a NEW instance.
        for (const signature of [...this.pairInstances.keys()]) {
            if (!seen.has(signature))
                this.pairInstances.delete(signature);
        }
        return withInstances;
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