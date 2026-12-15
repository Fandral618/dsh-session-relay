import type { RelayContext } from './dsh-context.js';
export interface CreateDeveloperOptions {
    name?: string;
    task?: string;
    /** A developer Session created by an earlier call whose pairing write failed. */
    developerSessionId?: string;
    signal: AbortSignal;
}
export interface CreatedDeveloper {
    reviewerSessionId: string;
    developerSessionId: string;
    title: string;
    pairName: string;
    promptSent: boolean;
    paired: boolean;
    note?: string;
}
/**
 * Uses the Host's ordinary-session API, not a subagent Session: subagent
 * Sessions are deliberately excluded from session-relay pairing candidates.
 */
export declare function createDeveloperSession(ctx: RelayContext, callerSessionId: string, options: CreateDeveloperOptions): Promise<CreatedDeveloper>;
