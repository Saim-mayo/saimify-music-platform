import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { usePlayerStore } from '@/store'
import SkipKeys from './SkipKeys'

describe('SkipKeys', () => {
  const open = () => render(
    <>
      <SkipKeys />
      <main><a href="/search">Find songs</a></main>
      <section className="stage"><button type="button">Queue</button><button type="button" className="key--play">Pause</button></section>
    </>,
  )
  const press = (name) => fireEvent.click(screen.getByRole('button', { name }))

  afterEach(() => act(() => usePlayerStore.setState({ currentTrack: null, isStageOpen: false })))

  it('leads past the navigation to the page', () => {
    open()
    press('Skip to the page')
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('leads to the big key of the player, but only while there is one', () => {
    open()
    expect(screen.queryByRole('button', { name: 'Skip to the player' })).toBeNull()

    act(() => usePlayerStore.setState({ currentTrack: { _id: '1', title: 'Pasoori' }, isStageOpen: true }))
    press('Skip to the player')

    expect(screen.getByRole('button', { name: 'Pause' })).toHaveFocus()
  })
})
