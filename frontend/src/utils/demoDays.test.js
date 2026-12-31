import test from 'node:test'
import assert from 'node:assert/strict'
import { daysLeft, dayOf, sayWhen } from './demoDays.js'

// Local time on purpose: a visitor counts the days on the clock of the own phone.
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute)

test('counts the nights that are left, not blocks of 24 hours', () => {
  const end = at(31, 9).toISOString()

  assert.equal(daysLeft(end, at(24, 9)), 7)
  assert.equal(daysLeft(end, at(24, 23, 59)), 7)
  assert.equal(daysLeft(end, at(25, 0, 1)), 6)
  assert.equal(daysLeft(end, at(30, 23)), 1)
  assert.equal(daysLeft(end, at(31, 1)), 0)
})

test('never goes below today', () => {
  assert.equal(daysLeft(at(24, 9).toISOString(), at(26, 9)), 0)
})

test('knows when the server did not say it', () => {
  assert.equal(daysLeft(undefined), null)
  assert.equal(daysLeft(null), null)
  assert.equal(daysLeft('soon'), null)
})

test('has words for it', () => {
  assert.deepEqual([0, 1, 2, 7, null].map(sayWhen), ['today', 'tomorrow', 'in 2 days', 'in 7 days', 'after 7 days'])
})

test('writes a day the same way at every hour', () => {
  assert.equal(dayOf(at(3, 0, 1)), '2026-12-03')
  assert.equal(dayOf(at(3, 23, 59)), '2026-12-03')
})
