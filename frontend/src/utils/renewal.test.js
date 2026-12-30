import assert from 'node:assert/strict'
import test from 'node:test'
import { getRenewal } from './renewal.js'

test('shows the date the server sends', () => {
  const renewal = getRenewal({ plan: 'pro', expiresAt: '2027-01-30T14:37:47.000Z', cancelAtPeriodEnd: false })

  assert.equal(renewal.label, 'Renews')
  assert.match(renewal.date, /2027/)
})

test('says "Ends" after a cancellation', () => {
  assert.equal(getRenewal({ expiresAt: '2027-01-30T14:37:47.000Z', cancelAtPeriodEnd: true }).label, 'Ends')
})

test('returns nothing without a paid plan', () => {
  assert.equal(getRenewal(null), null)
  assert.equal(getRenewal({ plan: 'free', expiresAt: null }), null)
  assert.equal(getRenewal({ expiresAt: 'not a date' }), null)
})
