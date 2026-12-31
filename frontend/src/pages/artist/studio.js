import { useEffect, useState } from 'react'
import { getApiErrorMessage } from '@/api'

export const GENRES = ['Pop', 'Hip-Hop', 'Rock', 'Electronic', 'R&B', 'Indie', 'Classical', 'Jazz', 'Folk', 'Bollywood', 'Punjabi', 'Pakistani', 'Sufi', 'Lofi', 'Other']

export const VISIBILITY = {
  public: { name: 'Public', note: 'Everyone can find and play it.' },
  unlisted: { name: 'Unlisted', note: 'Only people with the link can play it.' },
  private: { name: 'Private', note: 'Only you can see it.' },
}

// longest: what the server takes. An album is never unlisted.
export const KINDS = {
  song: { longest: 120, choices: ['public', 'unlisted', 'private'], afterDelete: 'Nobody can play this song any more.' },
  album: { longest: 100, choices: ['public', 'private'], afterDelete: 'The songs stay, only the album goes away.' },
}

/** What was typed and chosen for a new release. It stays when the form is closed. */
export function useDraft(empty) {
  const [draft, setDraft] = useState(empty)
  const { cover } = draft

  // The browser keeps a chosen picture in memory until it is told that nobody needs it.
  useEffect(() => () => { if (cover) URL.revokeObjectURL(cover.url) }, [cover])

  return [draft, (change) => setDraft((now) => ({ ...now, ...change })), () => setDraft(empty)]
}

/** Sends something and knows how it goes. send() answers true when it worked. */
export function useSending(work) {
  const [isBusy, setIsBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const send = async () => {
    setIsBusy(true)
    setProblem('')
    try {
      await work()
      return true
    } catch (error) {
      setProblem(getApiErrorMessage(error))
      return false
    } finally {
      setIsBusy(false)
    }
  }

  return { send, isBusy, problem }
}
