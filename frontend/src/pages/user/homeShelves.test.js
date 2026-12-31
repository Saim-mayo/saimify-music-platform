import assert from 'node:assert/strict'
import test from 'node:test'
import { GENRES } from '../../domain/genres.js'
import { groupByGenre, mostPlayed, pickOfTheDay, withOwnSongs, withoutTwins } from './homeShelves.js'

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

test('every kind of the search page gets its place, and knows the address of all its songs', () => {
  const kinds = groupByGenre(GENRES.flatMap(({ name }) => [song('one', name), song('two', name)]))

  assert.deepEqual(kinds.map(({ name }) => name), GENRES.map(({ name }) => name))
  assert.equal(kinds.find(({ name }) => name === 'R&B').address, '/search?q=R%26B')
})

test('uploads have one place of their own, after the four kinds that most people want', () => {
  const kinds = 'abcdef'.split('').map((name) => ({ name, songs: [song(name)] }))
  const own = [song('own')]
  const albums = [{ title: 'album' }]
  const names = (list) => list.map(({ name }) => name)

  assert.deepEqual(names(withOwnSongs(kinds, own, albums)), ['a', 'Background play', 'b', 'c', 'd', 'e', 'f'])
  assert.deepEqual(names(withOwnSongs(kinds.slice(0, 1), own)), ['a', 'Background play'])
  assert.deepEqual(names(withOwnSongs([], own)), ['Background play'])
  assert.deepEqual(withOwnSongs(kinds, own, albums)[1].songs, own)
  assert.deepEqual(withOwnSongs(kinds, own, albums)[1].albums, albums)
  assert.equal(withOwnSongs(kinds, [], albums), kinds)
})

test('the big covers are of all kinds, and other ones every day', () => {
  const DAY = 86_400_000
  const kinds = [{ songs: ['a1', 'a2', 'a3'] }, { songs: ['b1'] }, { songs: ['c1', 'c2'] }]

  assert.deepEqual(pickOfTheDay(kinds, 4, 0), ['a1', 'b1', 'c1', 'a2'])
  assert.deepEqual(pickOfTheDay(kinds, 4, DAY - 1), ['a1', 'b1', 'c1', 'a2'])
  assert.deepEqual(pickOfTheDay(kinds, 4, DAY), ['a2', 'b1', 'c2', 'a3'])
})

test('no big cover comes twice, also when there are few songs', () => {
  const kinds = [{ songs: ['a1', 'a2', 'a3'] }, { songs: ['b1'] }]

  for (let day = 0; day < 5; day += 1) {
    assert.deepEqual(pickOfTheDay(kinds, 8, day * 86_400_000).sort(), ['a1', 'a2', 'a3', 'b1'])
  }
  assert.deepEqual(pickOfTheDay([], 8), [])
})

test('the most played songs come first, a song that nobody has played is not among them', () => {
  const songs = [{ title: 'a', playCount: 2 }, { title: 'b', playCount: 0 }, { title: 'c', playCount: 9 }, { title: 'd' }]

  assert.deepEqual(mostPlayed(songs).map(({ title }) => title), ['c', 'a'])
  assert.deepEqual(songs.map(({ title }) => title), ['a', 'b', 'c', 'd'])
  assert.deepEqual(mostPlayed(), [])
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
