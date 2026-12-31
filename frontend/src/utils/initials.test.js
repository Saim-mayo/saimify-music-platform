import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getInitials } from './initials.js'

test('takes the first letters of two words', () => {
  assert.equal(getInitials('road trip to the mountains'), 'RT')
  assert.equal(getInitials('free_user'), 'FU')
  assert.equal(getInitials('  x '), 'X')
})

test('does not cut an emoji or a letter of another script in half', () => {
  assert.equal(getInitials('\u{1F98A}\u{1F525} Fox vibes'), '\u{1F98A}F')
  assert.equal(getInitials('\u067E\u0633\u0648\u0691\u06CC'), '\u067E')
})

test('has nothing to say about a name of dots', () => {
  assert.equal(getInitials(' ... '), '')
})
