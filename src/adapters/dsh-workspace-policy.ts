/** Adapter: same-workspace check backed by the DSH Workspace registry. */
import type { WorkspacePolicy } from '../core/ports.js'
import type { RelayContext } from '../dsh-context.js'

export class DshWorkspacePolicy implements WorkspacePolicy {
  constructor(private readonly ctx: RelayContext) {}

  sameWorkspace(leftSessionId: string, rightSessionId: string): boolean {
    const workspaces = this.ctx.workspaceRegistry?.list?.() ?? []
    return workspaces.some(
      (workspace) =>
        workspace.sessionIds.includes(leftSessionId) &&
        workspace.sessionIds.includes(rightSessionId),
    )
  }
}
