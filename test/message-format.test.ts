import assert from 'node:assert/strict'
import test from 'node:test'
import {
  deliveryNote,
  relayBlocks,
  relayText,
  roleLabel,
} from '../lib/core/message-format.js'

test('roleLabel maps the two sides', () => {
  assert.equal(roleLabel('developer'), '开发')
  assert.equal(roleLabel('reviewer'), '评审')
})

test('deliveryNote covers the delivery states', () => {
  assert.match(deliveryNote('auto', 'running'), /插队/)
  assert.match(deliveryNote('auto', 'idle'), /唤醒/)
  assert.match(deliveryNote('auto', 'cold'), /恢复/)
  assert.match(deliveryNote('queue', 'queue'), /不唤醒/)
  assert.match(deliveryNote('schedule', 'schedule'), /Schedule/)
})

test('relayBlocks carries the sender and pair in the header', () => {
  const blocks = relayBlocks({
    delivery: 'auto',
    callerRole: 'developer',
    callerSessionId: 'session-dev',
    pairName: 'Trade',
    hop: 1,
    note: '本条唤醒你开一个新回合。',
    body: '请评审这个提交。',
  })
  assert.equal(blocks.length, 2)
  assert.match(blocks[0]?.text ?? '', /\[session-relay\/auto hop=1\]/)
  assert.match(blocks[0]?.text ?? '', /来自开发会话 session-dev/)
  assert.match(blocks[0]?.text ?? '', /pair: Trade/)
  assert.match(blocks[0]?.text ?? '', /不是人类输入/)
  assert.equal(blocks[1]?.text, '请评审这个提交。')
  const text = relayText({
    delivery: 'auto',
    callerRole: 'developer',
    callerSessionId: 'session-dev',
    pairName: 'Trade',
    hop: 1,
    note: 'n',
    body: 'b',
  })
  assert.match(text, /\[session-relay\/auto hop=1\][\s\S]*\n\nb/)
})

test('relayBlocks carries a structured verdict in the envelope', () => {
  const blocks = relayBlocks({
    delivery: 'auto',
    callerRole: 'reviewer',
    callerSessionId: 'session-rev',
    pairName: 'Trade',
    hop: 1,
    kind: 'verdict',
    verdict: 'FAIL',
    threadId: 'thread-1',
    note: 'n',
    body: '结论见下',
  })
  assert.match(blocks[0]?.text ?? '', /kind=verdict verdict=FAIL thread=thread-1/)
})
