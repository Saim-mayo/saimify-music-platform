import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isTapGone, readShift, rememberTap } from './motion'

const row = (name) => `<div class="song-row"><button type="button">${name}</button></div>`

describe('what has to stay under the finger', () => {
  // How far each thing stands from the top of the screen. The window is 768 px high.
  let tops
  const find = (name) => [...document.querySelectorAll('button')].find((button) => button.textContent === name)
  const tap = (name) => rememberTap({ target: find(name) })

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
      return new DOMRect(0, tops[this.textContent] ?? 0, 320, 80)
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  const open = (page, places) => {
    document.body.innerHTML = page
    tops = places
  }

  it('is the tapped song', () => {
    open(`<main>${row('one')}${row('two')}</main>`, { one: 500, two: 600 })

    tap('one')
    tops = { one: 480, two: 900 }

    expect(readShift()).toBe(-20)
    expect(isTapGone()).toBe(false)
  })

  it('is nothing when the tapped thing has gone with the tap', () => {
    open(`<main><button type="button">cover</button>${row('one')}</main>`, { cover: 100, one: 600 })

    tap('cover')
    find('cover').remove()

    expect(readShift()).toBeNull()
    expect(isTapGone()).toBe(true)
  })

  // The keys go away with the player, and so does the list of the next songs on Home.
  it('is for a key of the player the first song in the lower half that stays', () => {
    open(
      `<section><button type="button">close</button></section><main>${row('above')}<section class="home-next">${row('next')}</section>${row('below')}${row('last')}</main>`,
      { above: 200, next: 450, below: 520, last: 600 },
    )

    tap('close')
    tops = { above: 200, next: 450, below: 300, last: 700 }

    expect(readShift()).toBe(-220)
  })

  it('is forgotten a moment later: then the page changes for another reason', async () => {
    open(`<main>${row('one')}</main>`, { one: 500 })

    tap('one')
    await new Promise((later) => { setTimeout(later) })

    expect(readShift()).toBeNull()
    expect(isTapGone()).toBe(false)
  })
})
