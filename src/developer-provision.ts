/** Create a fresh developer Session and pair it with the calling reviewer Session. */
import { randomUUID } from 'node:crypto'
import type { RelayContext } from './dsh-context.js'

export interface CreateDeveloperOptions {
  name?: string
  task?: string
  /** A developer Session created by an earlier call whose pairing write failed. */
  developerSessionId?: string
  signal: AbortSignal
}

export interface CreatedDeveloper {
  reviewerSessionId: string
  developerSessionId: string
  title: string
  pairName: string
  promptSent: boolean
  paired: boolean
  note?: string
}

/**
 * Uses the Host's ordinary-session API, not a subagent Session: subagent
 * Sessions are deliberately excluded from session-relay pairing candidates.
 */
export async function createDeveloperSession(
  ctx: RelayContext,
  callerSessionId: string,
  options: CreateDeveloperOptions,
): Promise<CreatedDeveloper> {
  const workspace = ctx.workspaceRegistry
    ?.list?.()
    ?.find((candidate) => candidate.sessionIds.includes(callerSessionId))
  if (workspace === undefined || workspace.id === undefined) {
    throw new Error('当前会话不属于任何 Workspace，无法创建同工作区的开发会话。')
  }
  if (ctx.sessionController.create === undefined) {
    throw new Error('当前 DSH Host 不提供 sessionController.create，无法新建普通会话。')
  }

  const editor = ctx.configEditor
  let entry = ctx.fiber?.entry
  if (entry === undefined) {
    entry = editor?.entries?.().find((candidate) => (candidate as { id?: unknown })?.id === 'session-relay')
  }
  if (editor === undefined || entry === undefined) {
    throw new Error('当前 profile 不提供 configEditor，无法把新会话加入 session-relay 配对。')
  }

  const suppliedDeveloperSessionId =
    typeof options.developerSessionId === 'string' ? options.developerSessionId.trim() : ''
  let developerSessionId: string
  const requestedName = typeof options.name === 'string' ? options.name.trim() : ''
  if (suppliedDeveloperSessionId.length > 0) {
    developerSessionId = suppliedDeveloperSessionId
  } else {
    const caller = ctx.agents.get(callerSessionId)
    const created = await ctx.sessionController.create({
      workspaceId: workspace.id,
      cwd: caller?.session.header?.cwd ?? workspace.path,
      agentPreset: caller?.session.header?.agentPreset,
    })
    developerSessionId = created.sessionId
  }

  const title = requestedName.length > 0 ? requestedName : `开发 · ${developerSessionId.slice(-8)}`
  const pairName = title
  let note: string | undefined

  if (suppliedDeveloperSessionId.length === 0 && ctx.sessionController.rename !== undefined) {
    try {
      await ctx.sessionController.rename({ sessionId: developerSessionId, title })
    } catch (error) {
      note = `开发会话已创建但标题未设置：${String((error as { message?: unknown })?.message ?? error)}`
    }
  }

  let paired = false
  try {
    await editor.edit(entry, (current, inherited) => {
      const currentPairs = Array.isArray(current.pairs) ? current.pairs : undefined
      const inheritedPairs = Array.isArray(inherited.pairs) ? inherited.pairs : []
      const basePairs = currentPairs ?? inheritedPairs
      const already = basePairs.some((candidate) => {
        const pair = candidate as Record<string, unknown>
        return (
          pair.developerSessionId === developerSessionId &&
          pair.reviewerSessionId === callerSessionId
        )
      })
      if (already) return { ...inherited, ...current, pairs: basePairs }
      return {
        ...inherited,
        ...current,
        pairs: [
          ...basePairs,
          {
            pairId: randomUUID(),
            name: pairName,
            project: workspace.title ?? '',
            developerSessionId,
            reviewerSessionId: callerSessionId,
            enabled: true,
          },
        ],
      }
    })
    paired = true
  } catch (error) {
    const message = String((error as { message?: unknown })?.message ?? error)
    return {
      reviewerSessionId: callerSessionId,
      developerSessionId,
      title,
      pairName,
      promptSent: false,
      paired: false,
      note: `已创建开发会话 ${developerSessionId}，但写入 session-relay 配对失败：${message}。请重试时传入 developerSessionId="${developerSessionId}" 补配对，不要再次新建会话。`,
    }
  }

  const task = typeof options.task === 'string' ? options.task.trim() : ''
  let promptSent = false
  if (task.length > 0) {
    if (ctx.sessionController.prompt === undefined) {
      note = `${note === undefined ? '' : `${note}；`}Host 不提供 sessionController.prompt，初始任务未发送`
    } else {
      try {
        await ctx.sessionController.prompt(
          {
            requestId: randomUUID(),
            sessionId: developerSessionId,
            mode: 'queue',
            content: [
              {
                type: 'text',
                text: `你是会话中继配对「${pairName}」的开发会话，评审会话是 ${callerSessionId}。\n\n${task}`,
              },
            ],
          },
          options.signal,
        )
        promptSent = true
      } catch (error) {
        note = `${note === undefined ? '' : `${note}；`}配对已创建，但初始任务发送失败：${String((error as { message?: unknown })?.message ?? error)}`
      }
    }
  }

  return { reviewerSessionId: callerSessionId, developerSessionId, title, pairName, promptSent, paired, ...(note === undefined ? {} : { note }) }
}
