import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BigCover from './BigCover'

const normalUrl = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`
const bigUrl = (id) => `https://i.ytimg.com/vi_webp/${id}/hq720.webp`
const song = (id) => ({ _id: id, title: `Song ${id}`, source: 'youtube', youtubeId: id, coverUrl: normalUrl(id) })

describe('BigCover', () => {
  let asked // the big pictures that were asked for. A test decides when and how each one is answered.
  let see // tells the cover that its place is on the screen, or not (a browser starts with that)

  const cover = () => screen.getByAltText('cover')
  const answer = (id, width) => act(async () => { asked[bigUrl(id)](width) })

  beforeEach(() => {
    asked = {}
    see = () => {}
    vi.stubGlobal('IntersectionObserver', class extends IntersectionObserver {
      constructor(tell) {
        super()
        see = (isIntersecting = true) => act(async () => { tell([{ isIntersecting }]) })
      }
    })
    vi.stubGlobal('Image', class {
      decode() {
        return new Promise((resolve, reject) => {
          asked[this.src] = (width) => {
            this.naturalWidth = width
            if (width) resolve()
            else reject(new Error('no network'))
          }
        })
      }
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete navigator.connection
  })

  it('shows the normal cover at once, and the sharp one when it has arrived', async () => {
    render(<BigCover item={song('a')} alt="cover" />)
    await see()

    expect(cover()).toHaveAttribute('src', normalUrl('a'))
    expect(cover()).not.toHaveAttribute('srcset')

    await answer('a', 1280)

    expect(cover()).toHaveAttribute('srcset', bigUrl('a'))
    expect(cover()).toHaveAttribute('decoding', 'sync')
    // The flight of the cover into the player looks for this address.
    expect(cover()).toHaveAttribute('src', normalUrl('a'))
  })

  it('fetches nothing before the place is seen', async () => {
    render(<BigCover item={song('a')} alt="cover" />)
    await see(false)

    expect(Object.keys(asked)).toEqual([])
    await see()
    expect(Object.keys(asked)).toEqual([bigUrl('a')])
  })

  it('keeps the normal cover when YouTube answers with its small grey picture', async () => {
    render(<BigCover item={song('a')} alt="cover" />)
    await see()
    await answer('a', 120)

    expect(cover()).not.toHaveAttribute('srcset')
  })

  it('keeps the normal cover without a network', async () => {
    render(<BigCover item={song('a')} alt="cover" />)
    await see()
    await answer('a', 0)

    expect(cover()).not.toHaveAttribute('srcset')
  })

  it('never shows the picture of the song before', async () => {
    const { rerender } = render(<BigCover item={song('a')} alt="cover" />)
    await see()
    rerender(<BigCover item={song('b')} alt="cover" />)
    await see()

    await answer('b', 1280)
    await answer('a', 1280) // the old one is late

    expect(cover()).toHaveAttribute('src', normalUrl('b'))
    expect(cover()).toHaveAttribute('srcset', bigUrl('b'))

    rerender(<BigCover item={song('c')} alt="cover" />)
    expect(cover()).not.toHaveAttribute('srcset')
  })

  it('fetches nothing for a song of our own', async () => {
    render(<BigCover item={{ title: 'Own song', source: 'upload', coverUrl: '/files/own.webp' }} alt="cover" />)
    await see()

    expect(Object.keys(asked)).toEqual([])
    expect(cover()).toHaveAttribute('src', '/files/own.webp')
  })

  it('fetches nothing when the visitor saves data', async () => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true })
    render(<BigCover item={song('a')} alt="cover" />)
    await see()

    expect(Object.keys(asked)).toEqual([])
  })

  it('passes the class on, and has an empty alt without one', () => {
    const { container } = render(<BigCover item={song('a')} className="song-cover" />)

    expect(container.firstChild).toHaveAttribute('class', 'song-cover')
    expect(container.firstChild).toHaveAttribute('alt', '')
  })

  it('shows the letters of the singer when the cover does not load, and the cover of the next song again', () => {
    const { container, rerender } = render(<BigCover item={{ ...song('a'), artistName: 'Ali Sethi', artist: { username: 'saimify_charts' } }} alt="cover" />)

    fireEvent.error(cover())
    fireEvent.error(container.querySelector('img')) // the small one is the same picture

    expect(container).toHaveTextContent('AS')
    rerender(<BigCover item={song('b')} alt="cover" />)
    expect(cover()).toHaveAttribute('src', normalUrl('b'))
  })

  // "Next" and "previous" in the player. There was no picture to watch then, and the whole app went away.
  it('tries the cover that did not load again when its song comes back', () => {
    const { container, rerender } = render(<BigCover item={song('a')} alt="cover" />)
    fireEvent.error(cover())
    rerender(<BigCover item={song('b')} alt="cover" />)

    rerender(<BigCover item={song('a')} alt="cover" />)

    expect(container.querySelector('img')).toHaveAttribute('src', normalUrl('a'))
  })

  it('shows letters when the song has no cover', () => {
    const { container } = render(<BigCover item={{ title: 'No picture', source: 'youtube', youtubeId: 'a' }} className="song-cover" />)

    expect(container.querySelector('img')).toBeNull()
    expect(container.firstChild).toHaveClass('song-cover')
    expect(container.firstChild).toHaveTextContent('NP')
  })
})
