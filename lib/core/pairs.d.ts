import type { Pair, Route } from './types.js';
/** Normalize the raw `pairs` config array into the only shape the router reads. */
export declare function normalizePairs(rawPairs: unknown): Pair[];
/** Enabled pairs in which the given session is either side. */
export declare function matchesFor(pairs: readonly Pair[], sessionId: string): Pair[];
/** Every session id that is a member of an enabled pair. */
export declare function pairedSessionIds(pairs: readonly Pair[]): Set<string>;
/**
 * Resolve the caller's peer. A caller may belong to several pairs; `hint` can
 * select one by its 1-based index, display name, or project name.
 */
export declare function resolveRoute(pairs: readonly Pair[], callerSessionId: string, hint?: string): Route;
