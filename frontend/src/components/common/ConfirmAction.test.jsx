import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import ConfirmAction from './ConfirmAction'

const ask = (onConfirm) => {
  const onClose = vi.fn()
  render(<MemoryRouter><ConfirmAction name="Raat" note="Nobody can play this song any more." onConfirm={onConfirm} onClose={onClose} /></MemoryRouter>)
  return onClose
}
const press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })

describe('ConfirmAction', () => {
  it('names what goes away, and Enter does not delete it', () => {
    ask(vi.fn())
    expect(screen.getByRole('dialog', { name: 'Delete “Raat”?' })).toHaveTextContent('Nobody can play this song any more.')
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
  })

  it('does nothing on "Cancel"', async () => {
    const onConfirm = vi.fn()
    const onClose = ask(onConfirm)
    await press('Cancel')
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('closes when it worked', async () => {
    const onConfirm = vi.fn().mockResolvedValue()
    const onClose = ask(onConfirm)
    await press('Delete')
    expect(onConfirm).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalled()
  })

  it('stays and says why when it did not work', async () => {
    const onClose = ask(vi.fn().mockRejectedValue({ response: { data: { message: 'Song not found' } } }))
    await press('Delete')
    expect(screen.getByRole('alert')).toHaveTextContent('Song not found')
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
    expect(onClose).not.toHaveBeenCalled()
  })
})
