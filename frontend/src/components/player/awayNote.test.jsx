import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { youtubeMedia } from '@/store/youtubeMedia'
import { startAwayNote } from './awayNote'

describe('the note about videos that pause', () => {
  let stop
  let toasts
  const onToast = (event) => toasts.push(event.detail.message)
  const comeBack = () => youtubeMedia.dispatchEvent(new Event('returned'))

  beforeEach(() => {
    toasts = []
    window.localStorage.clear()
    window.addEventListener('toast', onToast)
    stop = startAwayNote()
  })

  afterEach(() => {
    stop()
    window.removeEventListener('toast', onToast)
    vi.restoreAllMocks()
  })

  it('comes once on each device', () => {
    comeBack()
    comeBack()
    stop()
    stop = startAwayNote()
    comeBack()

    expect(toasts).toEqual([expect.stringMatching(/YouTube.*others keep playing/)])
  })

  it('stays away when it cannot remember that it was there', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })

    comeBack()
    comeBack()

    expect(toasts).toEqual([])
  })

  it('ends with the player', () => {
    stop()
    comeBack()

    expect(toasts).toEqual([])
  })
})
