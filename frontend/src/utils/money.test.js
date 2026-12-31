import assert from 'node:assert/strict'
import test from 'node:test'
import { formatMoney } from './money.js'

test('an amount of Stripe is in the smallest unit', () => {
  assert.match(formatMoney(999, 'usd'), /9[.,]99/)
  assert.match(formatMoney(0, 'usd'), /0[.,]00/)
  assert.equal(formatMoney(500), formatMoney(500, 'usd'))
})

test('a currency that does not exist breaks nothing', () => {
  assert.equal(formatMoney(999, 'a coin'), '9.99 a coin')
})
