import assert from 'node:assert/strict'
import test from 'node:test'
import { hasWords } from './findWords.js'

test('finds words in any order, in small letters and without their marks', () => {
  assert.equal(hasWords('Brahmāstra Kesariya', 'kesariya brahmastra'), true)
  assert.equal(hasWords('Road trip', 'TRIP'), true)
  assert.equal(hasWords('Road trip', 'road gym'), false)
})

test('finds everything without a word', () => {
  assert.equal(hasWords('Road trip', ''), true)
  assert.equal(hasWords('Road trip', '  '), true)
})
