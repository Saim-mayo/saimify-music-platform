import { describe, expect, it, vi } from 'vitest'
import { runtime } from '@/config/runtime'
import { getApiErrorMessage } from './errors'
import apiClient from './client'

vi.mock('./wakeServer', () => ({ waitForServer: async () => {} }))

const upload = (...megabytes) => {
  const formData = new FormData()
  formData.append('title', 'My song')
  megabytes.forEach((size, index) => {
    formData.append(`file${index}`, new File([new Uint8Array(size * 1024 * 1024)], `file${index}`))
  })
  const adapter = vi.fn(async (config) => ({ data: {}, status: 200, headers: {}, config }))
  return { adapter, request: apiClient.post('/music/upload', formData, { adapter }) }
}

describe('uploads', () => {
  it('stops files that are too large together and says why', async () => {
    const { adapter, request } = upload(runtime.maxUploadMb - 1, 2)

    const error = await request.catch((reason) => reason)
    expect(getApiErrorMessage(error)).toBe(`Your files are too large. The limit is ${runtime.maxUploadMb} MB in total.`)
    expect(error.response.data.message).toBe(error.message)
    expect(adapter).not.toHaveBeenCalled()
  })

  it('sends smaller files and gives a slow connection more time', async () => {
    const { adapter, request } = upload(runtime.maxUploadMb - 1)

    await request
    expect(adapter.mock.calls[0][0].timeout).toBe(120000)
  })

  it('leaves the other requests alone', async () => {
    const adapter = vi.fn(async (config) => ({ data: {}, status: 200, headers: {}, config }))

    await apiClient.post('/auth/login', { email: 'a@b.c' }, { adapter })
    expect(adapter.mock.calls[0][0].timeout).toBe(apiClient.defaults.timeout)
  })
})
