import assert from 'node:assert/strict'
import test from 'node:test'
import { ConfigPairDirectory } from '../lib/adapters/config-pair-directory.js'
import { MemoryDeliveryJournal } from '../lib/adapters/memory-delivery-journal.js'
import { SlidingWindowBudget } from '../lib/core/budgets.js'
import { RelayError } from '../lib/core/errors.js'
import type { DeliveryRequest, RelayTransport } from '../lib/core/ports.js'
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

function setup(limits: Partial<Limits> = {}) {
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
  const budgets = {
    messages: new SlidingWindowBudget(() => state.maxPerHour, 60_000, { now: () => 1_000 }),
    wakes: new SlidingWindowBudget(() => state.maxAutoWakePerHour, 60_000, { now: () => 1_000 }),
  }
  const service = new RelayService({
    pairs: new ConfigPairDirectory(() => rawPairs),
    transport,
    budgets,
    journal: new MemoryDeliveryJournal(),
    limits: () => state,
  })
  return { service, transport, budgets, state }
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
