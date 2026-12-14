/** Adapter: same-workspace check backed by the DSH Workspace registry. */
import type { WorkspacePolicy } from '../core/ports.js';
import type { RelayContext } from '../dsh-context.js';
export declare class DshWorkspacePolicy implements WorkspacePolicy {
    private readonly ctx;
    constructor(ctx: RelayContext);
    sameWorkspace(leftSessionId: string, rightSessionId: string): boolean;
}
