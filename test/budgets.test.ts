import assert from 'node:assert/strict'
import test from 'node:test'
import { SlidingWindowBudget } from '../lib/core/budgets.js'

test('SlidingWindowBudget allows up to the limit and expires after the window', () => {
  let now = 1_000
  let limit = 2
  const budget = new SlidingWindowBudget(() => limit, 1_000, { now: () => now })

  assert.equal(budget.canTake('a'), true)
  budget.record('a')
  assert.equal(budget.remaining('a'), 1)
  budget.record('a')
  assert.equal(budget.canTake('a'), false)
  assert.equal(budget.remaining('a'), 0)

  now = 2_000
  assert.equal(budget.canTake('a'), true)
  assert.equal(budget.remaining('a'), 2)

  limit = 3
  assert.equal(budget.remaining('a'), 3)
})

test('SlidingWindowBudget keeps separate keys independent', () => {
  const budget = new SlidingWindowBudget(() => 1, 60_000, { now: () => 5_000 })
  budget.record('a')
  assert.equal(budget.canTake('a'), false)
  assert.equal(budget.canTake('b'), true)
})
