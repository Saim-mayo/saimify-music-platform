import { useState } from 'react'
import { getApiErrorMessage } from '@/api'
import { Sheet } from '@/components/ui'

/**
 * The question before something goes away. note: what else happens with it.
 * onConfirm does it. When that fails, the sheet stays and says why.
 */
export default function ConfirmAction({ name, note, onConfirm, onClose }) {
  const [isBusy, setIsBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const confirm = async (leave) => {
    setIsBusy(true)
    setProblem('')
    try {
      await onConfirm()
      leave()
    } catch (error) {
      setProblem(getApiErrorMessage(error, 'Unable to delete this right now.'))
      setIsBusy(false)
    }
  }

  const question = `Delete “${name}”?`

  return (
    <Sheet title={question} head={<h2 className="collection-question">{question}</h2>} onClose={onClose}>
      {(leave) => (
        <div className="sheet-form">
          <p className="note">{note}</p>
          {problem ? <p className="error-text" role="alert">{problem}</p> : null}
          <button type="button" className="btn btn-danger" onClick={() => confirm(leave)} disabled={isBusy}>{isBusy ? 'Deleting…' : 'Delete'}</button>
          <button type="button" className="btn btn-ghost" onClick={leave}>Cancel</button>
        </div>
      )}
    </Sheet>
  )
}
