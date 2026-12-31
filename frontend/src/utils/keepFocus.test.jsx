import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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

  it('goes to the same button of the next song when one is taken out', async () => {
    render(<Songs names={['Tum Hi Ho', 'Pasoori', 'Kesariya']} />)

    await press('Remove Pasoori')

    expect(button('Remove Kesariya')).toHaveFocus()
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
