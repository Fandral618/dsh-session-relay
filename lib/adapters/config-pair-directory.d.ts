import type { PairDirectory } from '../core/ports.js';
import type { Pair, Route } from '../core/types.js';
export declare class ConfigPairDirectory implements PairDirectory {
    private readonly readRaw;
    private nextInstance;
    private readonly pairInstances;
    constructor(readRaw: () => unknown);
    list(): Pair[];
    matches(sessionId: string): Pair[];
    isPaired(sessionId: string): boolean;
    ids(): ReadonlySet<string>;
    resolve(callerSessionId: string, hint?: string): Route;
}
