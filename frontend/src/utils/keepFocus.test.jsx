import { act, fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Sheet } from '@/components/ui'
import keepFocus from './keepFocus'

describe('keepFocus', () => {
  const button = (name) => screen.getByRole('button', { name })
  // What a browser does with a key: the button has the focus, and its click counts no finger.
  const press = (name, detail = 0) => act(async () => {
    button(name).focus()
    fireEvent.click(button(name), { detail })
  })
  let stop = () => {}

  beforeEach(() => { stop = keepFocus() })
  afterEach(() => {
    stop()
    window.history.replaceState({}, '', '/')
  })

  function Songs({ names }) {
    const [songs, setSongs] = useState(names)
    return (
      <main>
        <button type="button">Play all</button>
        <ul>
          {songs.map((song) => (
            <li key={song}>
              <button type="button">{song}</button>
              <button type="button" onClick={() => setSongs(songs.filter((one) => one !== song))}>Remove {song}</button>
            </li>
          ))}
        </ul>
      </main>
    )
  }

  describe('a button that the Tab key reaches', () => {
    let shown
    beforeEach(() => { shown = vi.spyOn(Element.prototype, 'scrollIntoView') })
    afterEach(() => shown.mockRestore())

    const reach = (name) => act(async () => button(name).focus())

    it('is shown as a whole', async () => {
      render(<main className="content-area"><button type="button">Pasoori</button></main>)

      await reach('Pasoori')

      expect(shown).toHaveBeenCalledExactlyOnceWith({ block: 'nearest', inline: 'nearest' })
      expect(shown.mock.contexts[0]).toBe(button('Pasoori'))
    })

    it('goes to its own place in a row that snaps, else the row moves back and cuts it again', async () => {
      render(
        <main className="content-area">
          <div className="deck-track"><button type="button">Cover</button></div>
          <div className="shelf-track"><article data-testid="card"><button type="button">Song</button></article></div>
        </main>,
      )

      await reach('Cover')
      await reach('Song')

      expect(shown.mock.calls).toEqual([[{ block: 'nearest', inline: 'start' }], [{ block: 'nearest', inline: 'start' }]])
      expect(shown.mock.contexts).toEqual([button('Cover'), screen.getByTestId('card')])
    })

    // They stand still over the page. The page would move under them at every press of the key.
    it('does not move the page when it belongs to the player or the search field', async () => {
      render(
        <>
          <div className="stage"><button type="button">Pause</button></div>
          <main className="content-area"><form className="search-field"><button type="button">Clear</button></form></main>
        </>,
      )

      await reach('Pause')
      await reach('Clear')

      expect(shown).not.toHaveBeenCalled()
    })
  })

  it('goes to the same button of the next song when one is taken out', async () => {
    render(<Songs names={['Tum Hi Ho', 'Pasoori', 'Kesariya']} />)

    await press('Remove Pasoori')

    expect(button('Remove Kesariya')).toHaveFocus()
  })

  describe('with the player', () => {
    const PauseKey = () => <section className="stage"><button type="button" className="key--play">Pause</button></section>

    // What stands in the place of the covers would play another song, or take one out of the queue.
    it('goes to its key when a big cover has opened it and is gone', async () => {
      function Home() {
        const [isOpen, setIsOpen] = useState(false)
        return (
          <>
            {isOpen ? <PauseKey /> : null}
            <main>
              {isOpen ? null : <button type="button" onClick={() => setIsOpen(true)}>Play Pasoori</button>}
              <button type="button">Remove Kesariya</button>
            </main>
          </>
        )
      }
      render(<Home />)

      await press('Play Pasoori')

      expect(button('Pause')).toHaveFocus()
    })

    it('stays in the list when it was open before', async () => {
      render(<><PauseKey /><Songs names={['Tum Hi Ho', 'Pasoori', 'Kesariya']} /></>)

      await press('Remove Pasoori')

      expect(button('Remove Kesariya')).toHaveFocus()
    })
  })

  it('goes to the song before when the last one is taken out', async () => {
    render(<Songs names={['Tum Hi Ho', 'Pasoori']} />)

    await press('Remove Pasoori')

    expect(button('Remove Tum Hi Ho')).toHaveFocus()
  })

  // The page would move under the finger, and a phone could open its keyboard.
  it('does nothing for a finger or a mouse', async () => {
    render(<Songs names={['Tum Hi Ho', 'Pasoori']} />)

    await press('Remove Tum Hi Ho', 1)

    expect(document.body).toHaveFocus()
  })

  it('does not take the focus from somebody who has gone on', async () => {
    let answer
    function Late() {
      const [isThere, setIsThere] = useState(true)
      answer = () => setIsThere(false)
      return <main>{isThere ? <button type="button">Delete</button> : null}<button type="button">Search</button></main>
    }
    render(<Late />)
    await press('Delete')
    button('Search').focus()

    await act(async () => answer())

    expect(button('Search')).toHaveFocus()
  })

  it('comes back to a button that was switched off while the server worked', async () => {
    let answer
    function Saving() {
      const [isBusy, setIsBusy] = useState(false)
      answer = () => setIsBusy(false)
      return <main><button type="button" onClick={() => setIsBusy(true)} disabled={isBusy}>Save</button></main>
    }
    render(<Saving />)
    await press('Save')
    // A browser takes the focus away from a button that is switched off. jsdom does not, so something else takes it here.
    const thief = document.body.appendChild(document.createElement('input'))
    thief.focus()
    await act(async () => thief.remove())
    expect(document.body).toHaveFocus()

    await act(async () => answer())

    expect(button('Save')).toHaveFocus()
  })

  it('comes back to a button that chooses files through a hidden field', async () => {
    let answer
    function Adding() {
      const [isBusy, setIsBusy] = useState(false)
      const field = useRef(null)
      answer = () => setIsBusy(false)
      return (
        <main>
          <button type="button" onClick={() => { field.current.click(); setIsBusy(true) }} disabled={isBusy}>Add files</button>
          <input ref={field} type="file" hidden />
        </main>
      )
    }
    render(<Adding />)
    await press('Add files')
    const thief = document.body.appendChild(document.createElement('input'))
    thief.focus()
    await act(async () => thief.remove())

    await act(async () => answer())

    expect(button('Add files')).toHaveFocus()
  })

  it('goes to the start of another page', async () => {
    function Pages() {
      const [page, setPage] = useState('/library')
      const open = () => {
        window.history.replaceState({}, '', '/playlists/7')
        setPage('/playlists/7')
      }
      return <main>{page === '/library' ? <button type="button" key="old" onClick={open}>Road trip</button> : <button type="button" key="new">Play playlist</button>}</main>
    }
    window.history.replaceState({}, '', '/library')
    render(<Pages />)

    await press('Road trip')

    expect(screen.getByRole('main')).toHaveFocus()
  })

  describe('in a sheet', () => {
    function Menu() {
      const [step, setStep] = useState('')
      return (
        <main>
          <button type="button" onClick={() => setStep('Song')}>More</button>
          {step ? (
            <Sheet title={step} onClose={() => setStep('')}>
              {step === 'Song'
                ? <div key="menu"><button type="button">Like</button><button type="button" onClick={() => setStep('Add to playlist')}>Add</button></div>
                : <div key="lists"><button type="button">New playlist</button><button type="button" onClick={() => setStep('Song')}>Back</button></div>}
            </Sheet>
          ) : null}
        </main>
      )
    }

    it('goes to the first line of the next step, and back again', async () => {
      render(<MemoryRouter><Menu /></MemoryRouter>)
      await press('More')

      await press('Add')
      expect(button('New playlist')).toHaveFocus()

      await press('Back')
      expect(button('Like')).toHaveFocus()
    })

    it('goes to the next row of the page when the sheet has deleted its own row', async () => {
      function Library() {
        const [lists, setLists] = useState(['Gym', 'Road trip', 'Wedding'])
        const [chosen, setChosen] = useState('')
        return (
          <main>
            <ul>{lists.map((name) => <li key={name}><button type="button" onClick={() => setChosen(name)}>More for {name}</button></li>)}</ul>
            {chosen ? (
              <Sheet title={chosen} onClose={() => setChosen('')}>
                {(leave) => <button type="button" onClick={() => { setLists(lists.filter((name) => name !== chosen)); leave() }}>Delete</button>}
              </Sheet>
            ) : null}
          </main>
        )
      }
      render(<MemoryRouter><Library /></MemoryRouter>)
      await press('More for Road trip')

      await press('Delete')

      expect(screen.queryByRole('dialog')).toBeNull()
      expect(button('More for Wedding')).toHaveFocus()
    })
  })
})
