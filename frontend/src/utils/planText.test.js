import assert from 'node:assert/strict'
import test from 'node:test'
import { getPlanFeatures, getPlanName } from './planText.js'

test('writes the plan name with a capital letter', () => {
  assert.equal(getPlanName({ name: 'pro' }), 'Pro')
  assert.equal(getPlanName({ key: 'max' }), 'Max')
  assert.equal(getPlanName(null), 'Free')
})

test('describes limited and unlimited plans', () => {
  assert.deepEqual(
    getPlanFeatures({ features: { dailyPlayLimit: 10, canDownload: false, maxDownloads: 0, adFree: false } }),
    ['10 plays a day', 'No downloads']
  )
  assert.deepEqual(
    getPlanFeatures({ features: { dailyPlayLimit: null, canDownload: true, maxDownloads: 50, adFree: true } }),
    ['Unlimited plays', '50 downloads', 'No ads']
  )
  assert.deepEqual(
    getPlanFeatures({ features: { dailyPlayLimit: null, canDownload: true, maxDownloads: null, adFree: true } }),
    ['Unlimited plays', 'Unlimited downloads', 'No ads']
  )
})

test('a plan without features has no list', () => {
  assert.deepEqual(getPlanFeatures({}), [])
  assert.deepEqual(getPlanFeatures(), [])
})
