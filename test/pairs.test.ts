import assert from 'node:assert/strict'
import test from 'node:test'
import { RelayError } from '../lib/core/errors.js'
import { matchesFor, normalizePairs, pairedSessionIds, resolveRoute } from '../lib/core/pairs.js'

const raw = [
  {
    name: ' Trade ',
    project: ' Trade ',
    developerSessionId: ' dev-a ',
    reviewerSessionId: ' rev-a ',
    enabled: true,
  },
  {
    name: 'broken-same',
    project: '',
    developerSessionId: 'same',
    reviewerSessionId: 'same',
    enabled: true,
  },
  { name: 'half', developerSessionId: 'only-dev' },
  {
    name: '0.7-rust',
    project: '0.7-rust',
    developerSessionId: 'dev-b',
    reviewerSessionId: 'rev-b',
    enabled: true,
  },
]

test('normalizePairs trims fields and drops invalid entries', () => {
  const pairs = normalizePairs(raw)
  assert.equal(pairs.length, 2)
  assert.equal(pairs[0]?.name, 'Trade')
  assert.equal(pairs[0]?.developerSessionId, 'dev-a')
  assert.equal(pairs[0]?.reviewerSessionId, 'rev-a')
  assert.equal(pairs[0]?.index, 1)
  assert.equal(pairs[1]?.name, '0.7-rust')
  assert.equal(pairs[1]?.index, 4)
})

test('matchesFor and pairedSessionIds honour enabled', () => {
  const pairs = normalizePairs(raw)
  assert.equal(matchesFor(pairs, 'dev-a').length, 1)
  assert.equal(matchesFor(pairs, 'nobody').length, 0)
  const ids = pairedSessionIds(pairs)
  assert.equal(ids.has('dev-a'), true)
  assert.equal(ids.has('rev-a'), true)
  assert.equal(ids.has('same'), false)
})

test('resolveRoute infers caller role and peer from the pair', () => {
  const pairs = normalizePairs(raw)
  const developer = resolveRoute(pairs, 'dev-a')
  assert.equal(developer.callerRole, 'developer')
  assert.equal(developer.peerRole, 'reviewer')
  assert.equal(developer.peerId, 'rev-a')

  const reviewer = resolveRoute(pairs, 'rev-a')
  assert.equal(reviewer.callerRole, 'reviewer')
  assert.equal(reviewer.peerRole, 'developer')
  assert.equal(reviewer.peerId, 'dev-a')
})

test('resolveRoute reports not paired, unknown hint, and ambiguity by code', () => {
  const pairs = normalizePairs([
    { name: 'one', developerSessionId: 'dev', reviewerSessionId: 'rev-1' },
    { name: 'two', developerSessionId: 'dev', reviewerSessionId: 'rev-2' },
  ])

  assert.throws(
    () => resolveRoute(pairs, 'missing'),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_NOT_PAIRED',
  )
  assert.throws(
    () => resolveRoute(pairs, 'dev', 'nope'),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_PAIR_UNKNOWN',
  )
  assert.throws(
    () => resolveRoute(pairs, 'dev'),
    (error: unknown) => error instanceof RelayError && error.code === 'SESSION_RELAY_PAIR_AMBIGUOUS',
  )

  assert.equal(resolveRoute(pairs, 'dev', 'two').peerId, 'rev-2')
  assert.equal(resolveRoute(pairs, 'dev', '1').peerId, 'rev-1')
})
