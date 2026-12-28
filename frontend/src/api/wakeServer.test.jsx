import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const answer = (body, ok = true) => ({ ok, json: async () => body })

describe('waitForServer', () => {
  let wakeServer
  let ServerWakeNotice

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn())
    wakeServer = await import('./wakeServer')
    ServerWakeNotice = (await import('@/components/common/ServerWakeNotice')).default
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('asks once and shows nothing when the server is awake', async () => {
    fetch.mockResolvedValue(answer({ status: 'ok' }))
    render(<ServerWakeNotice />)

    await act(() => Promise.all([wakeServer.waitForServer(), wakeServer.waitForServer()]))

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('shows the notice while the server sleeps and hides it afterwards', async () => {
    const loadingPage = { ok: true, json: async () => { throw new SyntaxError('not JSON') } }
    fetch
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(loadingPage)
      .mockResolvedValue(answer({ status: 'ok' }))
    render(<ServerWakeNotice />)

    const done = wakeServer.waitForServer()
    await act(() => vi.advanceTimersByTimeAsync(3000))
    expect(screen.getByRole('status')).toHaveTextContent('waking up')

    await act(() => vi.advanceTimersByTimeAsync(2000))
    await done
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('gives up after 90 seconds and tries again on the next call', async () => {
    fetch.mockRejectedValue(new Error('down'))

    const done = wakeServer.waitForServer()
    await vi.advanceTimersByTimeAsync(95000)
    await done

    const calls = fetch.mock.calls.length
    fetch.mockResolvedValue(answer({ status: 'ok' }))
    await wakeServer.waitForServer()
    expect(fetch).toHaveBeenCalledTimes(calls + 1)
  })
})
