import { useId, useRef } from 'react'
import { Icon } from '@/components/ui'
import { runtime } from '@/config/runtime'
import { GENRES, OTHER } from '@/domain/genres'
import { useAuthStore } from '@/store'
import { KINDS, VISIBILITY } from './studio'

const SHORTEST_TITLE = 2
const PICTURES = 'image/jpeg,image/png,image/webp' // what the server takes

const sizeOf = (file) => `${(file.size / 1024 / 1024).toFixed(1)} MB`

/**
 * A form in a sheet. How the sending goes is known outside: an upload goes on when somebody closes
 * the sheet, and what went wrong still stands there when it is opened again.
 */
export function StudioForm({ sending, label, busyLabel, isReady = true, leave, children }) {
  const form = useRef(null)

  const submit = async (event) => {
    event.preventDefault()
    const isDone = await sending.send()
    if (isDone && form.current) leave()
  }

  return (
    <form className="sheet-form studio-form" ref={form} onSubmit={submit}>
      {children}
      {sending.problem ? <p className="error-text" role="alert">{sending.problem}</p> : null}
      <div className="studio-send">
        <button type="submit" className="btn btn-primary" disabled={sending.isBusy || !isReady}>{sending.isBusy ? busyLabel : label}</button>
      </div>
    </form>
  )
}

export function SongFile({ file, onChange }) {
  return (
    <label className="studio-file">
      {/* "required" only until a file is there: opened again, the form still has it, but this input does not know. */}
      <input type="file" accept="audio/*" required={!file} onChange={({ target }) => { if (target.files[0]) onChange(target.files[0]) }} aria-label="Song file" />
      <Icon name={file ? 'check' : 'add'} size={24} />
      <span>
        <strong>{file ? file.name : 'Choose a song'}</strong>
        <small>{file ? sizeOf(file) : `MP3 or WAV, with its cover up to ${runtime.maxUploadMb} MB`}</small>
      </span>
    </label>
  )
}

export function Title({ kind, value, onChange }) {
  return (
    <label className="field">
      <span>Title</span>
      <input className="input" value={value} onChange={(event) => onChange(event.target.value)} required minLength={SHORTEST_TITLE} maxLength={KINDS[kind].longest} autoComplete="off" enterKeyHint="done" />
    </label>
  )
}

/** The cover is a button that shows the chosen picture. */
export function CoverAndTitle({ kind, draft, onChange }) {
  const takeCover = ({ target }) => {
    const [file] = target.files
    if (file) onChange({ cover: { file, url: URL.createObjectURL(file) } })
  }

  return (
    <div className="studio-first">
      <label className="studio-cover">
        <input type="file" accept={PICTURES} onChange={takeCover} aria-label="Cover (optional)" />
        {draft.cover ? <img src={draft.cover.url} alt="The chosen cover" /> : <><Icon name="image" size={24} /><span>Cover</span></>}
      </label>
      <Title kind={kind} value={draft.title} onChange={(title) => onChange({ title })} />
    </div>
  )
}

export function Visibility({ kind, value, onChange }) {
  const isDemo = useAuthStore((state) => Boolean(state.user?.isDemo))
  const note = useId()

  // Anybody can start the demo and upload anything, so the server shows it to nobody else.
  if (isDemo) return <p className="note">Demo: only you can see it, and it is deleted with the demo account.</p>
  return (
    <>
      <label className="field">
        <span>Visibility</span>
        <select className="input" value={value} onChange={(event) => onChange(event.target.value)} aria-describedby={note}>
          {KINDS[kind].choices.map((choice) => <option key={choice} value={choice}>{VISIBILITY[choice].name}</option>)}
        </select>
      </label>
      <p className="note" id={note}>{VISIBILITY[value].note}</p>
    </>
  )
}

export function GenreAndVisibility({ kind, draft, onChange }) {
  return (
    <div className="studio-pair">
      <label className="field">
        <span>Genre (optional)</span>
        <select className="input" value={draft.genre} onChange={(event) => onChange({ genre: event.target.value })}>
          <option value="">None</option>
          {GENRES.map(({ name }) => <option key={name} value={name}>{name}</option>)}
          <option value={OTHER}>{OTHER}</option>
        </select>
      </label>
      <Visibility kind={kind} value={draft.visibility} onChange={(visibility) => onChange({ visibility })} />
    </div>
  )
}
