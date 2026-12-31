import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useHomeData from '@/features/home/useHomeData'
import { useAuthStore, usePlayerStore } from '@/store'
import Home from './Home'

vi.mock('@/features/home/useHomeData', () => ({ default: vi.fn() }))
vi.mock('@/store/youtubeMedia', () => ({ youtubeMedia: { prepare: vi.fn() } }))

const song = (n, genre) => ({ _id: `song-${n}`, title: `Song ${n}`, source: 'youtube', youtubeId: `video-${n}`, artistName: 'Singer', genre })
const popular = [song(1, 'Bollywood'), song(2, 'Pakistani'), song(3, 'Bollywood'), song(4, 'Pakistani')]

describe('Home', () => {
  const { playTrack } = usePlayerStore.getState()
  const play = vi.fn()

  const show = (songs, isDemo = false) => {
    useHomeData.mockReturnValue({ history: [], albums: [], trending: [], popular: songs, loading: {}, errors: {}, reload: vi.fn() })
    useAuthStore.setState({ user: { isDemo } })
    return render(<MemoryRouter><Home /></MemoryRouter>)
  }

  beforeEach(() => {
    play.mockClear()
    usePlayerStore.setState({ playTrack: play })
  })

  afterEach(() => {
    usePlayerStore.setState({ playTrack })
    useAuthStore.setState({ user: null })
  })

  it('plays the big song at one click', () => {
    show(popular)

    fireEvent.click(screen.getByLabelText('Featured song').querySelector('button'))

    expect(play).toHaveBeenCalledWith(popular[0], popular, 0)
    expect(screen.getByLabelText('Featured song')).toHaveTextContent('from YouTube')
  })

  it('has a panel for each kind of song, and plays a whole panel', () => {
    show(popular)

    const headings = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)
    expect(headings.slice(0, 2)).toEqual(['Pakistani', 'Bollywood'])

    fireEvent.click(screen.getByRole('button', { name: 'Play all of Pakistani' }))

    expect(play).toHaveBeenCalledWith(popular[1], [popular[1], popular[3]], 0)
  })

  it('tells a demo visitor at the end of the page, after the music', () => {
    const { container } = show(popular, true)

    expect(container.querySelector('.home-shell').lastElementChild).toHaveTextContent('Demo account')
  })

  it('works without any popular song', () => {
    show([])

    expect(screen.queryByLabelText('Featured song')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Recently played' })).toBeInTheDocument()
  })
})
