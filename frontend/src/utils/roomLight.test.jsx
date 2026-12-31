import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Light from '@/components/ui/Light'
import { mixLight, showLight } from './roomLight'

const RED = [[25, 0.2]]
const BLUE = [[265, 0.18], [200, 0.1], [300, 0.05]]
const GREEN = [[145, 0.15]]
const songs = [RED, BLUE, GREEN]

describe('the light of the room', () => {
  let layers
  const mount = () => {
    const { container, unmount } = render(<Light />)
    layers = [...container.querySelectorAll('i')]
    return unmount
  }

  const hueOf = (layer) => Number(layer.style.getPropertyValue('--h1'))
  const strengthOf = (layer) => Number(layer.style.opacity)
  const layerOf = ([[hue]]) => layers.find((layer) => hueOf(layer) === hue)
  const on = () => layers.filter((layer) => layer.classList.contains('is-on'))
  const smallThings = () => document.documentElement.style.getPropertyValue('--song-h')

  beforeEach(() => {
    mount()
    showLight(RED)
  })

  describe('of a new song', () => {
    it('comes in the layer that is off, while the old one goes in its own colour', () => {
      const before = layerOf(RED)

      showLight(BLUE)

      expect(on()).toEqual([layerOf(BLUE)])
      expect(before).not.toBe(layerOf(BLUE))
      expect(hueOf(before)).toBe(25)
      expect(smallThings()).toBe('265')
    })

    it('has up to three tones, and one tone fills all three places', () => {
      const tonesOf = (layer) => [1, 2, 3].map((i) => [`--h${i}`, `--c${i}`].map((name) => Number(layer.style.getPropertyValue(name))))

      showLight(BLUE)

      expect(tonesOf(layerOf(BLUE))).toEqual(BLUE)
      expect(tonesOf(layerOf(RED))).toEqual([RED[0], RED[0], RED[0]])
    })

    it('does not change when the next song has the same tones', () => {
      const [before] = on()

      showLight([[25, 0.2]])

      expect(on()).toEqual([before])
    })

    it('waits for the page when it is not there yet', () => {
      const unmount = mount()
      unmount()
      showLight(GREEN)

      mount()

      expect(on().map(hueOf)).toEqual([145])
    })
  })

  describe('under a finger that pulls from song to song', () => {
    // A phone can do that with every frame. A new colour would paint the big light again.
    it('only changes its strength between two songs, never its colours', () => {
      mixLight(songs, 0.2)
      expect(strengthOf(layerOf(RED))).toBeGreaterThan(strengthOf(layerOf(BLUE)))
      const newColours = layers.map((layer) => vi.spyOn(layer.style, 'setProperty'))

      mixLight(songs, 0.5)
      mixLight(songs, 0.8)

      expect(strengthOf(layerOf(RED))).toBeLessThan(strengthOf(layerOf(BLUE)))
      newColours.forEach((write) => expect(write).not.toHaveBeenCalled())
    })

    it('takes a new colour only in a layer that nobody sees', () => {
      mixLight(songs, 0.999)
      const [red, blue] = [layerOf(RED), layerOf(BLUE)]
      expect(strengthOf(red)).toBeLessThan(0.01)

      mixLight(songs, 1)

      expect(hueOf(red)).toBe(145)
      expect(strengthOf(red)).toBe(0)
      expect(hueOf(blue)).toBe(265)
      expect(strengthOf(blue)).toBe(1)
    })

    it('does not get dark on the way', () => {
      for (let place = 0; place <= 2; place += 0.1) {
        mixLight(songs, place)
        const [one, two] = layers.map(strengthOf)
        expect(1 - (1 - one) * (1 - two)).toBeGreaterThan(0.9)
      }
    })

    it('gives the small things the colour of the song that is nearer', () => {
      mixLight(songs, 0.4)
      expect(smallThings()).toBe('25')

      mixLight(songs, 0.6)
      expect(smallThings()).toBe('265')
    })

    it('stays at the last song when the finger pulls further', () => {
      mixLight(songs, 2)
      expect(Math.max(...layers.map(strengthOf))).toBe(1)
      expect(layers.map(hueOf)).toEqual([145, 145])

      expect(() => mixLight(songs, 3)).not.toThrow()
      expect(smallThings()).toBe('145')
    })

    it.each([[0.1, RED], [0.9, BLUE]])('hands over to the song that was tapped, at %d: the stronger light goes in its own colour', (place, tones) => {
      mixLight(songs, place)
      const strong = layerOf(tones)

      showLight(GREEN)

      expect(layers.map((layer) => layer.style.opacity)).toEqual(['', ''])
      expect(on()).toEqual([layerOf(GREEN)])
      expect(on()).not.toContain(strong)
      expect(hueOf(strong)).toBe(tones[0][0])
    })
  })
})
