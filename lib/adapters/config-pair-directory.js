/** Adapter: PairDirectory over the volatile DSH plugin config. */
import { matchesFor, normalizePairs, pairedSessionIds, resolveRoute } from '../core/pairs.js';
export class ConfigPairDirectory {
    readRaw;
    constructor(readRaw) {
        this.readRaw = readRaw;
    }
    list() {
        return normalizePairs(this.readRaw());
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