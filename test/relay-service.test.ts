import assert from 'node:assert/strict'
import test from 'node:test'
import { ConfigPairDirectory } from '../lib/adapters/config-pair-directory.js'
import { MemoryDeliveryJournal } from '../lib/adapters/memory-delivery-journal.js'
import { MemoryThreadLedger } from '../lib/adapters/memory-thread-ledger.js'
import { SlidingWindowBudget } from '../lib/core/budgets.js'
import { RelayDeliveryUnknownError, RelayError } from '../lib/core/errors.js'
import type {
  DeliveryRequest,
  RelayTransport,
  ReminderRequest,
  ReminderScheduler,
  WorkspacePolicy,
} from '../lib/core/ports.js'
import { RelayService, chooseDelivery } from '../lib/core/relay-service.js'
import type { DeliveryReceipt, Limits } from '../lib/core/types.js'

const rawPairs = [
  {
    name: 'Trade',
    project: 'Trade',
    developerSessionId: 'dev-a',
    reviewerSessionId: 'rev-a',
    enabled: true,
  },
]

class FakeTransport implements RelayTransport {
  calls: DeliveryRequest[] = []
  failNext = false
  async deliver(request: DeliveryRequest): Promise<DeliveryReceipt> {
    this.calls.push(request)
    if (this.failNext) {
      this.failNext = false
      throw new Error('boom')
    }
    const id = `message-${this.calls.length}`
    const outcome =
      request.delivery === 'queue'
        ? 'queued'
        : request.delivery === 'schedule'
          ? 'scheduled'
          : 'steered'
    return { outcome, messageId: id, ref: id, note: 'ok' }
  }
}

class FakeReminders implements ReminderScheduler {
  scheduled: ReminderRequest[] = []
  cancelled: string[] = []
  async schedule(request: ReminderRequest): Promise<string> {
    this.scheduled.push(request)
    return `reminder-${this.scheduled.length}`
  }
  async cancel(taskId: string): Promise<void> {
    this.cancelled.push(taskId)
  }
}

function setup(
  limits: Partial<Limits> = {},
  workspace: WorkspacePolicy = { sameWorkspace: () => true },
  pairs = rawPairs,
) {
  const state: Limits = {
    budgetEnabled: true,
    maxPerHour: 100,
    maxTextLength: 1000,
    autoWake: true,
    maxAutoWakePerHour: 30,
    maxHops: 20,
    ...limits,
  }
  const transport = new FakeTransport()
  const threads = new MemoryThreadLedger()
  const reminders = new FakeReminders()
  const budgets = {
    messages: new SlidingWindowBudget(() => state.maxPerHour, 60_000, { now: () => 1_000 }),
    wakes: new SlidingWindowBudget(() => state.maxAutoWakePerHour, 60_000, { now: () => 1_000 }),
  }
  const service = new RelayService({
    pairs: new ConfigPairDirectory(() => pairs),
    transport,
    budgets,
    journal: new MemoryDeliveryJournal(),
    threads,
    reminders,
    workspace,
    limits: () => state,
  })
  return { service, transport, budgets, state, threads, reminders }
}

const signal = new AbortController().signal

test('RelayService routes a developer call to the reviewer and returns a full receipt', async () => {
  const { service, transport } = setup()
  const result = await service.send({ callerSessionId: 'dev-a', text: '  hi  ', signal })

  assert.equal(transport.calls.length, 1)
  assert.equal(transport.calls[0]?.delivery, 'auto')
  assert.equal(transport.calls[0]?.peerId, 'rev-a')
  assert.equal(transport.calls[0]?.callerRole, 'developer')
  assert.equal(transport.calls[0]?.peerRole, 'reviewer')
  assert.equal(transport.calls[0]?.text, 'hi')
  assert.equal(transport.calls[0]?.hop, 1)
  assert.equal(result.delivered, 'steered')
  assert.equal(result.direction, 'reviewer')
  assert.equal(result.pair, 'Trade')
  assert.equal(result.targetSessionId, 'rev-a')
  assert.equal(result.callerSessionId, 'dev-a')
})

test('RelayService validates text, direction, and limits', async () => {
  const { service } = setup({ maxTextLength: 5 })

  await assert.rejects(
    service.send({ callerSessionId: 'dev-a', text: '   ', signal }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_EMPTY_MESSAGE',
  )
  await assert.rejects(
    service.send({ callerSessionId: 'dev-a', text: '123456', signal }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_MESSAGE_TOO_LONG',
  )
  await assert.rejects(
    service.send({ callerSessionId: 'dev-a', text: 'ok', to: 'developer', signal }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_DIRECTION_MISMATCH',
  )
  await assert.rejects(
    service.send({ callerSessionId: 'nope', text: 'ok', signal }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_NOT_PAIRED',
  )
})

test('chooseDelivery honours explicit delivery, wake, and autoWake', () => {
  assert.equal(chooseDelivery('schedule', false, true), 'schedule')
  assert.equal(chooseDelivery(undefined, false, true), 'queue')
  assert.equal(chooseDelivery(undefined, true, false), 'auto')
  assert.equal(chooseDelivery(undefined, undefined, true), 'auto')
  assert.equal(chooseDelivery(undefined, undefined, false), 'queue')
})

test('message quota is per caller and only successful sends consume it', async () => {
  const { service, transport, budgets } = setup({ maxPerHour: 1 })
  transport.failNext = true

  await assert.rejects(service.send({ callerSessionId: 'dev-a', text: 'first', signal }))
  assert.equal(budgets.messages.remaining('dev-a'), 1)

  await service.send({ callerSessionId: 'dev-a', text: 'first', signal })
  await assert.rejects(
    service.send({ callerSessionId: 'dev-a', text: 'second', signal }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_RATE_LIMITED',
  )
  assert.equal(transport.calls.length, 2)
})

test('wake budget is per pair; queue does not consume it', async () => {
  const { service, budgets } = setup({ maxAutoWakePerHour: 1 })
  await service.send({ callerSessionId: 'dev-a', text: 'one', signal })
  assert.equal(budgets.wakes.remaining('Trade'), 0)

  await assert.rejects(
    service.send({ callerSessionId: 'dev-a', text: 'two', signal }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_WAKE_BUDGET_EXHAUSTED',
  )
  const queued = await service.send({ callerSessionId: 'dev-a', text: 'three', delivery: 'queue', signal })
  assert.equal(queued.delivered, 'queued')
})

test('idempotencyKey returns the first receipt without a second delivery', async () => {
  const { service, transport } = setup()
  const first = await service.send({ callerSessionId: 'dev-a', text: 'hi', signal, idempotencyKey: 'call-1' })
  const second = await service.send({ callerSessionId: 'dev-a', text: 'other', signal, idempotencyKey: 'call-1' })
  assert.equal(transport.calls.length, 1)
  assert.deepEqual(second, first)
})

test('budgetEnabled=false skips both budgets but maxHops still guards the chain', async () => {
  const { service, transport } = setup({
    budgetEnabled: false,
    maxPerHour: 1,
    maxAutoWakePerHour: 1,
    maxHops: 1,
  })
  await service.send({ callerSessionId: 'dev-a', text: 'one', signal })
  await service.send({ callerSessionId: 'dev-a', text: 'two', signal })
  assert.equal(transport.calls.length, 2)

  await assert.rejects(
    service.send({ callerSessionId: 'dev-a', text: 'three', hop: 2, signal }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_MAX_HOPS',
  )
  await service.send({ callerSessionId: 'dev-a', text: 'three', hop: 2, delivery: 'queue', signal })
  assert.equal(transport.calls.length, 3)
})

test('request / reply / verdict threads: pending, replyTo and close', async () => {
  const { service, transport, threads } = setup()
  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审 commit abc',
    kind: 'request',
    signal,
  })
  assert.ok(request.threadId?.startsWith('relay-'))
  assert.equal(transport.calls[0]?.kind, 'request')
  assert.equal(transport.calls[0]?.threadId, request.threadId)
  assert.equal(service.pending('dev-a').length, 1)
  assert.equal(service.pending('rev-a').length, 0)

  const reply = await service.send({
    callerSessionId: 'rev-a',
    text: '收到，正在看',
    replyTo: request.messageId,
    signal,
  })
  assert.equal(reply.threadId, request.threadId)
  assert.equal(transport.calls[1]?.kind, 'reply')
  assert.equal(service.pending('dev-a').length, 0)

  const verdict = await service.send({
    callerSessionId: 'rev-a',
    text: 'PASS',
    kind: 'verdict',
    verdict: 'PASS',
    threadId: request.threadId,
    signal,
  })
  assert.equal(verdict.threadId, request.threadId)
  const closed = threads.get(request.threadId!)
  assert.equal(closed?.status, 'closed')
  assert.equal(closed?.verdict, 'PASS')

  await assert.rejects(
    service.send({
      callerSessionId: 'rev-a',
      text: 'extra',
      kind: 'reply',
      threadId: request.threadId,
      signal,
    }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_THREAD_CLOSED',
  )
})

test('thread direction, missing thread, verdict without verdict are rejected', async () => {
  const { service } = setup()
  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请求',
    kind: 'request',
    signal,
  })

  await assert.rejects(
    service.send({ callerSessionId: 'rev-a', text: 'x', kind: 'reply', threadId: 'nope', signal }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_THREAD_NOT_FOUND',
  )
  await assert.rejects(
    service.send({
      callerSessionId: 'dev-a',
      text: 'x',
      kind: 'reply',
      threadId: request.threadId,
      signal,
    }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_THREAD_DIRECTION',
  )
  await assert.rejects(
    service.send({
      callerSessionId: 'rev-a',
      text: 'PASS',
      kind: 'verdict',
      threadId: request.threadId,
      signal,
    }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_INVALID_MESSAGE',
  )
})

test('awaitReplySeconds schedules a reminder and a verdict cancels it', async () => {
  const { service, reminders, threads } = setup()
  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    awaitReplySeconds: 600,
    signal,
  })
  assert.equal(reminders.scheduled.length, 1)
  assert.equal(reminders.scheduled[0]?.afterSeconds, 600)
  assert.equal(reminders.scheduled[0]?.sessionId, 'dev-a')
  assert.equal(threads.get(request.threadId!)?.reminderTaskId, 'reminder-1')

  await service.send({
    callerSessionId: 'rev-a',
    text: 'PASS',
    kind: 'verdict',
    verdict: 'PASS',
    threadId: request.threadId,
    signal,
  })
  assert.deepEqual(reminders.cancelled, ['reminder-1'])
  assert.equal(threads.get(request.threadId!)?.reminderTaskId, undefined)
})

test('cross-workspace pairing is rejected by the host policy', async () => {
  const { service, transport } = setup({}, { sameWorkspace: () => false })
  await assert.rejects(
    service.send({ callerSessionId: 'dev-a', text: 'hello', signal }),
    (error: unknown) =>
      error instanceof RelayError && error.code === 'SESSION_RELAY_CROSS_WORKSPACE',
  )
  assert.equal(transport.calls.length, 0)
})

for (const kind of ['verdict', 'reply'] as const) {
  test(`a ${kind} before the reminder task id returns cancels the late reminder`, async () => {
    const { service, threads, reminders } = setup()
    let release: ((taskId: string) => void) | undefined
    let notifyScheduled: (() => void) | undefined
    const scheduled = new Promise<void>((resolve) => {
      notifyScheduled = resolve
    })
    reminders.schedule = () =>
      new Promise<string>((resolve) => {
        release = resolve
        notifyScheduled?.()
      })

    const requestPromise = service.send({
      callerSessionId: 'dev-a',
      text: '请评审',
      kind: 'request',
      awaitReplySeconds: 600,
      signal,
    })
    await scheduled
    const thread = threads.listForRequester('dev-a')[0]
    assert.ok(thread)

    const answer = {
      callerSessionId: 'rev-a',
      text: kind === 'verdict' ? 'PASS' : '收到',
      kind,
      threadId: thread.id,
      signal,
      ...(kind === 'verdict' ? { verdict: 'PASS' as const } : {}),
    }
    await service.send(answer)
    assert.equal(thread.status, kind === 'verdict' ? 'closed' : 'open')
    assert.equal(thread.reminderTaskId, undefined)

    release?.('late-reminder')
    const result = await requestPromise
    assert.equal(result.threadId, thread.id)
    assert.deepEqual(reminders.cancelled, ['late-reminder'])
    assert.equal(thread.reminderTaskId, undefined)
  })
}

test('a reply follows its thread, not another pair of the same reviewer', async () => {
  const pairs = [
    {
      name: 'Pair-A',
      project: 'demo',
      developerSessionId: 'dev-a',
      reviewerSessionId: 'rev-a',
      enabled: true,
    },
    {
      name: 'Pair-B',
      project: 'demo',
      developerSessionId: 'dev-b',
      reviewerSessionId: 'rev-a',
      enabled: true,
    },
  ]
  const { service, transport, threads } = setup({}, { sameWorkspace: () => true }, pairs)
  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })
  const threadId = request.threadId!

  await assert.rejects(
    service.send({
      callerSessionId: 'rev-a',
      text: 'PASS',
      kind: 'verdict',
      verdict: 'PASS',
      threadId,
      pairHint: 'Pair-B',
      signal,
    }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_THREAD_PAIR_MISMATCH',
  )
  assert.equal(transport.calls.length, 1)

  const verdict = await service.send({
    callerSessionId: 'rev-a',
    text: 'PASS',
    kind: 'verdict',
    verdict: 'PASS',
    threadId,
    signal,
  })
  assert.equal(verdict.targetSessionId, 'dev-a')
  assert.equal(verdict.direction, 'developer')
  assert.equal(verdict.pair, 'Pair-A')
  assert.equal(transport.calls.at(-1)?.peerId, 'dev-a')
  assert.equal(transport.calls.at(-1)?.verdict, 'PASS')
  assert.equal(threads.get(threadId)?.status, 'closed')
})

test('concurrent verdicts on one thread deliver only the first', async () => {
  const { service, transport, threads } = setup()
  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })
  const threadId = request.threadId!
  const pass = service.send({
    callerSessionId: 'rev-a',
    text: 'PASS',
    kind: 'verdict',
    verdict: 'PASS',
    threadId,
    signal,
  })
  await assert.rejects(
    service.send({
      callerSessionId: 'rev-a',
      text: 'FAIL',
      kind: 'verdict',
      verdict: 'FAIL',
      threadId,
      signal,
    }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_THREAD_BUSY',
  )
  await pass
  assert.equal(threads.get(threadId)?.status, 'closed')
  assert.equal(threads.get(threadId)?.verdict, 'PASS')
  assert.equal(transport.calls.filter((call) => call.kind === 'verdict').length, 1)
})

test('concurrent sends with the same idempotency key call the transport once', async () => {
  const { service, transport } = setup()
  const input = {
    callerSessionId: 'dev-a',
    text: '同一条',
    idempotencyKey: 'same-call-key',
    signal,
  }
  const [first, second] = await Promise.all([service.send(input), service.send(input)])
  assert.equal(transport.calls.length, 1)
  assert.equal(first.messageId, second.messageId)
})

test('a reply arriving before the request delivery receipt returns still finds its thread', async () => {
  const { service, transport, threads } = setup()
  const original = transport.deliver.bind(transport)
  let replied = false
  transport.deliver = async (request) => {
    const receipt = await original(request)
    if (!replied && request.kind === 'request' && request.threadId !== undefined) {
      replied = true
      await service.send({
        callerSessionId: 'rev-a',
        text: '收到',
        kind: 'reply',
        threadId: request.threadId,
        signal,
      })
    }
    return receipt
  }

  const result = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })
  const thread = threads.get(result.threadId!)!
  assert.equal(thread.status, 'open')
  assert.equal(thread.replyMessageIds.length, 1)
  assert.equal(transport.calls.filter((call) => call.kind === 'reply').length, 1)
})

test('a possibly-enqueued delivery is reported uncertain and is not resent by the same key', async () => {
  const { service, transport, threads } = setup()
  let attempts = 0
  const original = transport.deliver.bind(transport)
  transport.deliver = async (request) => {
    attempts += 1
    if (attempts === 1) {
      throw new RelayDeliveryUnknownError(
        'SESSION_RELAY_DELIVERY_UNKNOWN',
        'flush failed after enqueue',
        'message-uncertain',
      )
    }
    return original(request)
  }
  const input = {
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request' as const,
    idempotencyKey: 'ambiguous-1',
    signal,
  }
  const first = await service.send(input)
  assert.equal(first.delivered, 'uncertain')
  assert.equal(first.messageId, 'message-uncertain')
  assert.equal(threads.get(first.threadId!)?.status, 'uncertain')
  const again = await service.send(input)
  assert.equal(again.delivered, 'uncertain')
  assert.equal(attempts, 1)
})

test('a definitively failed request removes its opening thread', async () => {
  const { service, transport, threads } = setup()
  transport.failNext = true
  await assert.rejects(
    service.send({ callerSessionId: 'dev-a', text: '请评审', kind: 'request', signal }),
    /boom/,
  )
  assert.equal(threads.listForRequester('dev-a').length, 0)
})

test('a valid verdict can resolve a request-delivery uncertainty', async () => {
  const { service, transport, threads } = setup()
  let threw = false
  const original = transport.deliver.bind(transport)
  transport.deliver = async (request) => {
    if (!threw && request.kind === 'request') {
      threw = true
      throw new RelayDeliveryUnknownError(
        'SESSION_RELAY_DELIVERY_UNKNOWN',
        'flush failed after enqueue',
        'message-unknown',
      )
    }
    return original(request)
  }

  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })
  assert.equal(request.delivered, 'uncertain')
  const thread = threads.get(request.threadId!)!
  assert.equal(thread.status, 'uncertain')
  assert.equal(thread.deliveryUncertainty, 'request')
  assert.equal(thread.requestMessageId, 'message-unknown')
  assert.equal(service.pending('dev-a').length, 1)

  const verdict = await service.send({
    callerSessionId: 'rev-a',
    text: 'PASS',
    kind: 'verdict',
    verdict: 'PASS',
    threadId: request.threadId,
    signal,
  })
  assert.equal(verdict.delivered, 'steered')
  assert.equal(thread.status, 'closed')
  assert.equal(thread.verdict, 'PASS')
  assert.equal(thread.deliveryUncertainty, undefined)
  assert.equal(service.pending('dev-a').length, 0)
})

test('an uncertain verdict stays blocked', async () => {
  const { service, transport, threads } = setup()
  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })
  transport.deliver = async () => {
    throw new RelayDeliveryUnknownError(
      'SESSION_RELAY_DELIVERY_UNKNOWN',
      'flush failed after enqueue',
      'message-unknown-verdict',
    )
  }
  const first = await service.send({
    callerSessionId: 'rev-a',
    text: 'PASS',
    kind: 'verdict',
    verdict: 'PASS',
    threadId: request.threadId,
    signal,
  })
  assert.equal(first.delivered, 'uncertain')
  assert.equal(threads.get(request.threadId!)?.deliveryUncertainty, 'verdict')
  await assert.rejects(
    service.send({
      callerSessionId: 'rev-a',
      text: 'FAIL',
      kind: 'verdict',
      verdict: 'FAIL',
      threadId: request.threadId,
      signal,
    }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_THREAD_BUSY',
  )
})

test('an early reply may carry threadId together with the request messageId', async () => {
  const { service, transport } = setup()
  const original = transport.deliver.bind(transport)
  let replied = false
  transport.deliver = async (request) => {
    const receipt = await original(request)
    if (!replied && request.kind === 'request' && request.threadId !== undefined) {
      replied = true
      await service.send({
        callerSessionId: 'rev-a',
        text: '收到',
        kind: 'reply',
        threadId: request.threadId,
        replyTo: receipt.messageId,
        signal,
      })
    }
    return receipt
  }
  await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })
  assert.equal(replied, true)
  assert.equal(transport.calls.filter((call) => call.kind === 'reply').length, 1)
})

test('a replyTo-only early reply is rejected until the request receipt exists', async () => {
  const { service, transport } = setup()
  const original = transport.deliver.bind(transport)
  let checked = false
  transport.deliver = async (request) => {
    const receipt = await original(request)
    if (!checked && request.kind === 'request') {
      checked = true
      await assert.rejects(
        service.send({
          callerSessionId: 'rev-a',
          text: '收到',
          kind: 'reply',
          replyTo: receipt.messageId,
          signal,
        }),
        (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_THREAD_NOT_FOUND',
      )
    }
    return receipt
  }
  await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })
  assert.equal(checked, true)
})

test('removing a pair also disconnects its old thread', async () => {
  const pairs = [
    {
      name: 'Pair-A',
      project: 'demo',
      developerSessionId: 'dev-a',
      reviewerSessionId: 'rev-a',
      enabled: true,
    },
    {
      name: 'Pair-B',
      project: 'demo',
      developerSessionId: 'dev-b',
      reviewerSessionId: 'rev-a',
      enabled: true,
    },
  ]
  const { service, transport, threads } = setup({}, { sameWorkspace: () => true }, pairs)
  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })
  pairs.splice(0, 1)
  await assert.rejects(
    service.send({
      callerSessionId: 'rev-a',
      text: 'PASS',
      kind: 'verdict',
      verdict: 'PASS',
      threadId: request.threadId,
      signal,
    }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_PAIR_REMOVED',
  )
  assert.equal(threads.get(request.threadId!)?.status, 'open')
  assert.equal(service.pending('dev-a').length, 0)
  assert.equal(transport.calls.filter((call) => call.kind === 'verdict').length, 0)
})

test('a failed verdict after the request receipt succeeds keeps the request pending and reminder', async () => {
  const { service, transport, threads, reminders } = setup()
  let resolveRequest: ((receipt: DeliveryReceipt) => void) | undefined
  let rejectVerdict: ((error: Error) => void) | undefined
  transport.deliver = (request) =>
    new Promise<DeliveryReceipt>((resolve, reject) => {
      if (request.kind === 'request') resolveRequest = resolve
      else if (request.kind === 'verdict') rejectVerdict = reject
    })

  const requestPromise = service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    awaitReplySeconds: 600,
    signal,
  })
  const thread = threads.listForRequester('dev-a')[0]!
  const passPromise = service.send({
    callerSessionId: 'rev-a',
    text: 'PASS',
    kind: 'verdict',
    verdict: 'PASS',
    threadId: thread.id,
    signal,
  })

  resolveRequest!({ outcome: 'steered', messageId: 'request-msg', ref: 'request-msg', note: 'ok' })
  await requestPromise
  assert.equal(thread.status, 'open')
  assert.equal(reminders.scheduled.length, 1)

  rejectVerdict!(new Error('verdict delivery definitely failed'))
  await assert.rejects(passPromise, /definitely failed/)
  assert.equal(thread.status, 'open')
  assert.equal(thread.verdictPending, false)
  assert.equal(thread.replyMessageIds.length, 0)
  assert.equal(service.pending('dev-a').length, 1)
  assert.equal(reminders.cancelled.length, 0)
  assert.equal(thread.reminderTaskId, 'reminder-1')
})

test('a failed verdict before the request receipt succeeds still leaves the request pending', async () => {
  const { service, transport, threads, reminders } = setup()
  let resolveRequest: ((receipt: DeliveryReceipt) => void) | undefined
  let rejectVerdict: ((error: Error) => void) | undefined
  transport.deliver = (request) =>
    new Promise<DeliveryReceipt>((resolve, reject) => {
      if (request.kind === 'request') resolveRequest = resolve
      else if (request.kind === 'verdict') rejectVerdict = reject
    })

  const requestPromise = service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    awaitReplySeconds: 600,
    signal,
  })
  const thread = threads.listForRequester('dev-a')[0]!
  const passPromise = service.send({
    callerSessionId: 'rev-a',
    text: 'PASS',
    kind: 'verdict',
    verdict: 'PASS',
    threadId: thread.id,
    signal,
  })

  rejectVerdict!(new Error('verdict delivery definitely failed'))
  await assert.rejects(passPromise, /definitely failed/)
  resolveRequest!({ outcome: 'steered', messageId: 'request-msg', ref: 'request-msg', note: 'ok' })
  await requestPromise

  assert.equal(thread.status, 'open')
  assert.equal(thread.verdictPending, false)
  assert.equal(service.pending('dev-a').length, 1)
  assert.equal(reminders.scheduled.length, 1)
  assert.equal(reminders.cancelled.length, 0)
})

test('removing and re-adding the same two sessions does not revive the old thread', async () => {
  const first = {
    pairId: 'pair-a-1',
    name: 'Pair-A',
    project: 'demo',
    developerSessionId: 'dev-a',
    reviewerSessionId: 'rev-a',
    enabled: true,
  }
  const pairs = [first]
  const { service, transport, threads } = setup({}, { sameWorkspace: () => true }, pairs)
  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })
  pairs.splice(0, 1)
  pairs.push({ ...first, pairId: 'pair-a-2' })
  assert.equal(service.pending('dev-a').length, 0)
  await assert.rejects(
    service.send({
      callerSessionId: 'rev-a',
      text: 'PASS',
      kind: 'verdict',
      verdict: 'PASS',
      threadId: request.threadId,
      signal,
    }),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_PAIR_REMOVED',
  )
  assert.equal(threads.get(request.threadId!)?.status, 'open')
  assert.equal(transport.calls.filter((call) => call.kind === 'verdict').length, 0)
})

test('deleting another pair does not invalidate an unchanged pair after a JSON reload', async () => {
  const pairA = {
    pairId: 'pair-a-stable',
    name: 'Pair-A',
    project: 'demo',
    developerSessionId: 'dev-a',
    reviewerSessionId: 'rev-a',
    enabled: true,
  }
  const pairB = {
    pairId: 'pair-b-stable',
    name: 'Pair-B',
    project: 'demo',
    developerSessionId: 'dev-b',
    reviewerSessionId: 'rev-b',
    enabled: true,
  }
  const pairs = [pairA, pairB]
  const { service, transport, threads } = setup({}, { sameWorkspace: () => true }, pairs)
  const request = await service.send({
    callerSessionId: 'dev-a',
    text: '请评审',
    kind: 'request',
    signal,
  })

  // Simulate the popup deleting only B and the config being JSON-cloned.
  const afterSave = JSON.parse(JSON.stringify(pairs.slice(0, 1))) as typeof pairs
  pairs.splice(0, pairs.length, ...afterSave)
  assert.equal(service.pending('dev-a').length, 1)
  await service.send({
    callerSessionId: 'rev-a',
    text: 'PASS',
    kind: 'verdict',
    verdict: 'PASS',
    threadId: request.threadId,
    signal,
  })
  assert.equal(threads.get(request.threadId!)?.status, 'closed')
  assert.equal(transport.calls.filter((call) => call.kind === 'verdict').length, 1)
})
