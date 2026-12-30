import assert from 'node:assert/strict'
import test from 'node:test'
import { getRenewal } from './renewal.js'

test('shows the date the server sends', () => {
  const renewal = getRenewal({ plan: 'pro', stripeSubscriptionId: 'sub_1', expiresAt: '2027-01-30T14:37:47.000Z', cancelAtPeriodEnd: false })

  assert.equal(renewal.label, 'Renews')
  assert.match(renewal.date, /2027/)
})

test('says "Ends" after a cancellation', () => {
  assert.equal(getRenewal({ stripeSubscriptionId: 'sub_1', expiresAt: '2027-01-30T14:37:47.000Z', cancelAtPeriodEnd: true }).label, 'Ends')
})

test('says "Ends" for the demo, which has no subscription at Stripe', () => {
  assert.equal(getRenewal({ plan: 'max', stripeSubscriptionId: null, expiresAt: '2026-12-31T20:00:00.000Z' }).label, 'Ends')
})

test('returns nothing without a paid plan', () => {
  assert.equal(getRenewal(null), null)
  assert.equal(getRenewal({ plan: 'free', expiresAt: null }), null)
  assert.equal(getRenewal({ expiresAt: 'not a date' }), null)
})
