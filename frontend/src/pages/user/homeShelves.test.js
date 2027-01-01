import assert from 'node:assert/strict'
import test from 'node:test'
import { GENRES } from '../../domain/genres.js'
import { arrange, groupByGenre, mostPlayed, pickOfTheDay, sortUploads, withoutTwins } from './homeShelves.js'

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

// The songs of one kind: b1 was played most, then b2 …
const many = (genre, count) => Array.from({ length: count }, (_, i) => ({ _id: `${genre[0].toLowerCase()}${i + 1}`, genre, playCount: count - i }))
const ids = (songs) => songs.map((item) => item._id)

test('every song stands in one place of Home, whatever was heard', () => {
  const songs = [...many('Pakistani', 20), ...many('Bollywood', 20), ...many('Sufi', 20)]
  const heard = [songs[0], songs[25], songs[0], songs[50]]

  for (let day = 0; day < 40; day += 1) {
    const { deck, recent, hot } = arrange(songs, heard, day * 86_400_000)

    assert.deepEqual(ids(recent), [ids(songs)[0], ids(songs)[25], ids(songs)[50]])
    assert.equal(hot.length, 10)
    assert.equal(deck.length, 8)
    assert.equal(new Set([...ids(deck), ...ids(recent), ...ids(hot)]).size, 3 + 10 + 8)
  }
})

test('one or two played songs are no shelf "Most played", and they are free for the other places', () => {
  const played = (count) => many('Pakistani', 12).map((item, i) => ({ ...item, playCount: i < count ? 5 : 0 }))

  const { deck, hot } = arrange(played(2), [], 0)
  assert.deepEqual(hot, [])
  assert.deepEqual(ids(deck).slice(0, 2), ['p1', 'p2'])
  assert.deepEqual(ids(arrange(played(3), [], 0).hot), ['p1', 'p2', 'p3'])
})

test('in its kind a song of another place comes last, and none is lost', () => {
  const songs = [...many('Pakistani', 14), ...many('Bollywood', 14)]
  const { deck, recent, hot, kinds } = arrange(songs, [songs[3]], 0)
  const elsewhere = new Set(ids([...deck, ...recent, ...hot]))

  for (const { songs: list, free } of kinds) {
    assert.equal(list.length, 14)
    const places = ids(list).map((id) => elsewhere.has(id))
    assert.deepEqual(places, [...places].sort())
    assert.equal(free, places.indexOf(true))
  }
})

test('an app with a few songs shows them big, also when all of them were heard', () => {
  const songs = many('Pakistani', 5)
  const { deck, recent } = arrange(songs, songs, 0)

  assert.equal(recent.length, 5)
  assert.equal(deck.length, 4)
  assert.equal(new Set(ids(deck)).size, 4)
  assert.deepEqual(arrange([songs[0]], [songs[0]], 0).deck, [songs[0]])

  // Two are new and three were heard: the new ones come first, and none of them twice.
  const unplayed = songs.map((item) => ({ ...item, playCount: 0 }))
  for (let day = 0; day < 5; day += 1) {
    const half = ids(arrange(unplayed, unplayed.slice(0, 3), day * 86_400_000).deck)
    assert.deepEqual(half.slice(0, 2).sort(), ['p4', 'p5'])
    assert.equal(new Set(half).size, 4)
  }
})

test('the big covers are of songs that everybody knows: every kind begins with them', () => {
  const songs = many('Punjabi', 200).map((item) => ({ ...item, playCount: 0 }))
  const known = new Set(ids(songs.slice(0, 20)))

  for (let day = 0; day < 40; day += 1) {
    for (const id of ids(arrange(songs, [], day * 86_400_000).deck)) assert.ok(known.has(id), id)
  }
})

test('a Home without anything is empty', () => {
  assert.deepEqual(arrange(), { deck: [], kinds: [], recent: [], hot: [] })
})

test('an album has its whole songs, and a song on no album stands alone', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((_id) => ({ _id, youtubeId: `video ${_id}` }))
  // An album knows only the ids of its songs. One of them is not public any more.
  const albums = [
    { _id: 'first', title: 'First', musics: [{ _id: 'b' }, { _id: 'gone' }, { _id: 'a' }] },
    { _id: 'second', title: 'Nothing left', musics: [{ _id: 'gone' }] },
    { _id: 'third', title: 'Without a list' }
  ]
  const uploads = sortUploads([a, b, c], albums)

  assert.deepEqual(uploads.albums.map(({ title, songs }) => [title, songs]), [['First', [b, a]]])
  assert.deepEqual(uploads.singles, [c])
  assert.deepEqual(sortUploads(), { albums: [], singles: [] })
})
