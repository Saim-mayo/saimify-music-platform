import assert from 'node:assert/strict'
import test from 'node:test'
import { groupByGenre } from './homeShelves.js'

const song = (title, genre) => ({ title, genre })
const shape = (panels) => panels.map((panel) => [panel.name, panel.songs.map((item) => item.title)])

test('songs are grouped by kind, in the order of the panels', () => {
  const songs = [song('b1', 'Bollywood'), song('p1', 'Pakistani'), song('b2', 'Bollywood'), song('p2', 'Pakistani')]

  assert.deepEqual(shape(groupByGenre(songs)), [['Pakistani', ['p1', 'p2']], ['Bollywood', ['b1', 'b2']]])
})

test('a lone song and songs without a known kind share the last panel, none is lost', () => {
  const songs = [song('s1', 'Sufi'), song('pop', 'Pop'), song('none')]

  assert.deepEqual(shape(groupByGenre(songs)), [['More songs', ['s1', 'pop', 'none']]])
})

test('no songs, no panels', () => {
  assert.deepEqual(groupByGenre([]), [])
  assert.deepEqual(groupByGenre(), [])
})
