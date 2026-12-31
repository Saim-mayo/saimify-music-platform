import assert from 'node:assert/strict'
import test from 'node:test'
import { groupByGenre, withoutTwins } from './homeShelves.js'

const song = (title, genre) => ({ title, genre })
const shape = (kinds) => kinds.map((kind) => [kind.name, kind.songs.map((item) => item.title)])

test('songs are grouped by kind, in the order friends look for them', () => {
  const songs = [song('b1', 'Bollywood'), song('p1', 'Pakistani'), song('b2', 'Bollywood'), song('p2', 'Pakistani')]

  assert.deepEqual(shape(groupByGenre(songs)), [['Pakistani', ['p1', 'p2']], ['Bollywood', ['b1', 'b2']]])
})

test('a lone song and songs without a known kind share the last place, none is lost', () => {
  const songs = [song('s1', 'Sufi'), song('pop', 'Pop'), song('none')]

  assert.deepEqual(shape(groupByGenre(songs)), [['More songs', ['s1', 'pop', 'none']]])
})

test('no songs, no kinds', () => {
  assert.deepEqual(groupByGenre([]), [])
  assert.deepEqual(groupByGenre(), [])
})

test('a song that was heard three times stands once in the history, at its latest place', () => {
  const history = [{ _id: 'a' }, { _id: 'b' }, { _id: 'a' }, { _id: 'c' }, { _id: 'a' }]

  assert.deepEqual(withoutTwins(history).map((item) => item._id), ['a', 'b', 'c'])
})

test('a deleted song leaves no hole in the history', () => {
  assert.deepEqual(withoutTwins([null, { _id: 'a' }, { title: 'without an id' }]), [{ _id: 'a' }])
  assert.deepEqual(withoutTwins(), [])
})
