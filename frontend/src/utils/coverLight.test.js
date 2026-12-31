import assert from 'node:assert/strict'
import test from 'node:test'
import { tonesOf, tonesOfGenre } from './coverLight.js'

const RED = [220, 20, 40]
const BLUE = [20, 60, 230]
const SKIN = [225, 172, 140]
const GREY = [128, 128, 128]

// parts: [colour, number of pixels]
const picture = (...parts) => parts.flatMap(([colour, count]) => Array.from({ length: count }, () => [...colour, 255]).flat())
const isNear = (hue, wanted) => Math.abs(((hue - wanted + 540) % 360) - 180) < 12

test('the strongest colour comes first, the second one follows', () => {
  const [first, second] = tonesOf(picture([RED, 900], [BLUE, 400]))

  assert.ok(isNear(first[0], 23), `red, not ${first[0]}`)
  assert.ok(isNear(second[0], 265), `blue, not ${second[0]}`)
})

test('a face does not win against the colour of the clothes', () => {
  const [first] = tonesOf(picture([SKIN, 1500], [BLUE, 500]))

  assert.ok(isNear(first[0], 265), `blue, not ${first[0]}`)
})

test('a cover without a colour gets a warm lamp, dimmer than the one of an empty room', () => {
  const lamp = tonesOf([])
  const [hue, chroma] = lamp[0]

  assert.equal(hue, tonesOfGenre()[0][0])
  assert.ok(chroma > 0.05 && chroma < tonesOfGenre()[0][1], `not ${chroma}`)
  assert.deepEqual(tonesOf(picture([GREY, 2000], [[0, 0, 0], 500])), lamp)
  // A few blue pixels are not the colour of a cover.
  assert.deepEqual(tonesOf(picture([GREY, 2000], [BLUE, 30])), lamp)
})

test('a loud cover stays below the limit, so the light cannot blind', () => {
  for (const [, chroma] of tonesOf(picture([[255, 0, 0], 900], [[0, 255, 0], 900], [[255, 0, 255], 900]))) {
    assert.ok(chroma <= 0.2)
  }
})

test('a song without a readable cover gets the light of its kind of music', () => {
  assert.notDeepEqual(tonesOfGenre('Sufi'), tonesOfGenre('Punjabi'))
  assert.deepEqual(tonesOfGenre('Unknown'), tonesOfGenre())
})
