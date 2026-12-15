import assert from 'node:assert/strict'
import test from 'node:test'
import { createDeveloperSession } from '../lib/developer-provision.js'
import type { RelayContext } from '../lib/dsh-context.js'

function makeContext() {
  const recorded: {
    create?: Record<string, unknown>
    rename?: Record<string, unknown>
    prompt?: Record<string, unknown>
    config?: Record<string, unknown>
    promptCalls: number
  } = { promptCalls: 0 }
  const ctx = {
    workspaceRegistry: {
      list: () => [
        { id: 'ws-1', path: 'C:/work', title: 'Demo', sessionIds: ['reviewer-session'] },
      ],
    },
    agents: {
      get: (id: string) =>
        id === 'reviewer-session'
          ? {
              id,
              session: { id, header: { cwd: 'C:/work', agentPreset: 'default' } },
              status: 'idle',
              steer() {},
              followup() {},
              send() {},
            }
          : undefined,
      list: () => [],
    },
    sessionController: {
      resolveAgent: async () => ({ error: { code: 'session/not-found' } }),
      create: async (request: Record<string, unknown>) => {
        recorded.create = request
        return { sessionId: 'session-new-1234' }
      },
      rename: async (request: Record<string, unknown>) => {
        recorded.rename = request
        return {}
      },
      prompt: async (request: Record<string, unknown>) => {
        recorded.promptCalls += 1
        recorded.prompt = request
        return { accepted: true }
      },
    },
    configEditor: {
      edit: async (
        _entry: unknown,
        change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
      ) => {
        recorded.config = change({ pairs: [{ name: 'existing' }] }, {})
      },
    },
    fiber: { entry: { id: 'session-relay' } },
  } as unknown as RelayContext
  return { ctx, recorded }
}

test('createDeveloperSession creates a same-workspace developer and appends one pair', async () => {
  const { ctx, recorded } = makeContext()
  const result = await createDeveloperSession(ctx, 'reviewer-session', {
    name: 'Review Bot',
    task: '请检查这个提交',
    signal: new AbortController().signal,
  })

  assert.deepEqual(recorded.create, {
    workspaceId: 'ws-1',
    cwd: 'C:/work',
    agentPreset: 'default',
  })
  assert.deepEqual(recorded.rename, { sessionId: 'session-new-1234', title: 'Review Bot' })
  assert.equal(result.developerSessionId, 'session-new-1234')
  assert.equal(result.reviewerSessionId, 'reviewer-session')
  assert.equal(result.promptSent, true)
  assert.equal(result.paired, true)
  assert.equal(recorded.promptCalls, 1)
  assert.match(String((recorded.prompt?.content as { text: string }[])[0]?.text), /请检查这个提交/)
  const pairs = recorded.config?.pairs as Record<string, unknown>[]
  assert.equal(pairs.length, 2)
  assert.equal(pairs[1]?.name, 'Review Bot')
  assert.equal(pairs[1]?.project, 'Demo')
  assert.equal(pairs[1]?.developerSessionId, 'session-new-1234')
  assert.equal(pairs[1]?.reviewerSessionId, 'reviewer-session')
  assert.equal(pairs[1]?.enabled, true)
  assert.equal(typeof pairs[1]?.pairId, 'string')
})

test('createDeveloperSession does not prompt when no task is supplied', async () => {
  const { ctx, recorded } = makeContext()
  const result = await createDeveloperSession(ctx, 'reviewer-session', {
    signal: new AbortController().signal,
  })
  assert.equal(result.promptSent, false)
  assert.equal(result.paired, true)
  assert.equal(recorded.promptCalls, 0)
  assert.match(result.title, /^开发 · /)
})

test('createDeveloperSession returns the new session when the pair write fails and retries by id', async () => {
  const { ctx, recorded } = makeContext()
  const originalEdit = ctx.configEditor!.edit
  let failOnce = true
  ctx.configEditor!.edit = async (entry, change) => {
    if (failOnce) {
      failOnce = false
      throw new Error('config write rejected')
    }
    return originalEdit(entry, change)
  }

  const first = await createDeveloperSession(ctx, 'reviewer-session', {
    name: 'Orphan Dev',
    task: '请检查这个提交',
    signal: new AbortController().signal,
  })
  assert.equal(first.paired, false)
  assert.equal(first.developerSessionId, 'session-new-1234')
  assert.equal(first.promptSent, false)
  assert.match(first.note ?? '', /developerSessionId="session-new-1234"/)
  assert.equal(recorded.promptCalls, 0)

  recorded.create = undefined
  recorded.rename = undefined
  const retry = await createDeveloperSession(ctx, 'reviewer-session', {
    developerSessionId: first.developerSessionId,
    name: 'Orphan Dev',
    task: '请检查这个提交',
    signal: new AbortController().signal,
  })
  assert.equal(retry.paired, true)
  assert.equal(retry.developerSessionId, first.developerSessionId)
  assert.equal(recorded.create, undefined)
  assert.equal(recorded.promptCalls, 1)
  const pairs = recorded.config?.pairs as Record<string, unknown>[]
  assert.equal(pairs.length, 2)
  assert.equal(pairs[1]?.developerSessionId, 'session-new-1234')
})
