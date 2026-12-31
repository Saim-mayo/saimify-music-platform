import { useRef, useState } from 'react'
import { Icon, Sheet } from '@/components/ui'
import { StudioForm, Title, Visibility } from './StudioForm'
import { KINDS, useSending } from './studio'

/** Changes a song or an album, or takes it away after a question. */
export default function ReleaseSheet({ kind, item, save, remove, onClose }) {
  const [draft, setDraft] = useState({ title: item.title || '', visibility: item.visibility || 'public' })
  const [isAsking, setIsAsking] = useState(false)
  const saving = useSending(() => save(item._id, draft))
  const removing = useSending(() => remove(item._id))
  const question = useRef(null)

  const removeIt = async (leave) => {
    const isDone = await removing.send()
    // Not there any more: somebody closed the sheet before the answer came.
    if (isDone && question.current) leave()
  }

  const title = isAsking ? `Delete “${item.title}”?` : `Edit ${kind}`
  const head = isAsking ? (
    <>
      <button type="button" className="key" onClick={() => setIsAsking(false)} aria-label="Back"><Icon name="back" size={22} /></button>
      <h2 className="collection-question">{title}</h2>
    </>
  ) : null

  return (
    <Sheet title={title} head={head} onClose={onClose}>
      {(leave) => (isAsking ? (
        <div className="sheet-step sheet-form" key="question" ref={question}>
          <p className="note">{KINDS[kind].afterDelete}</p>
          {removing.problem ? <p className="error-text" role="alert">{removing.problem}</p> : null}
          <button type="button" className="btn btn-danger" onClick={() => removeIt(leave)} disabled={removing.isBusy}>{removing.isBusy ? 'Deleting…' : 'Delete'}</button>
          {/* The lowest place, where a second quick tap on "Delete song" lands. */}
          <button type="button" className="btn btn-ghost" onClick={leave} autoFocus>Cancel</button>
        </div>
      ) : (
        <div className="sheet-step" key="form">
          <StudioForm sending={saving} label="Save" busyLabel="Saving…" leave={leave}>
            <Title kind={kind} value={draft.title} onChange={(value) => setDraft({ ...draft, title: value })} />
            <Visibility kind={kind} value={draft.visibility} onChange={(value) => setDraft({ ...draft, visibility: value })} />
          </StudioForm>
          <div className="menu">
            <button type="button" className="menu-item is-danger" onClick={() => setIsAsking(true)}><Icon name="trash" size={22} /><span>Delete {kind}</span></button>
          </div>
        </div>
      ))}
    </Sheet>
  )
}
