export class DshWorkspacePolicy {
    ctx;
    constructor(ctx) {
        this.ctx = ctx;
    }
    sameWorkspace(leftSessionId, rightSessionId) {
        const workspaces = this.ctx.workspaceRegistry?.list?.() ?? [];
        return workspaces.some((workspace) => workspace.sessionIds.includes(leftSessionId) &&
            workspace.sessionIds.includes(rightSessionId));
    }
}
//# sourceMappingURL=dsh-workspace-policy.js.map