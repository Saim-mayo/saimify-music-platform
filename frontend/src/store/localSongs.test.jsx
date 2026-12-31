import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/api'
import { FakeAudio, nextTick } from '@/test/fakeAudio'
import { useAuthStore } from './authStore'
import * as disk from './localFiles'
import { readName, useLocalSongsStore } from './localSongsStore'
import { createMediaElement } from './mediaElement'
import { usePlayerStore } from './playerStore'
import { YouTubeMedia } from './youtubeMedia'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))
vi.mock('./localFiles', () => ({ readFiles: vi.fn(), storeFile: vi.fn(), deleteFile: vi.fn() }))

const mp3 = (name, size = 3) => new File(['x'.repeat(size)], name, { type: 'audio/mpeg' })

describe('songs of this device', () => {
  const { adapter } = apiClient.defaults
  const { createObjectURL, revokeObjectURL } = URL
  const files = () => useLocalSongsStore.getState()
  const player = () => usePlayerStore.getState()
  const online = (n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Song ${n}` })
  let requests
  let stored
  let first

  const play = async (queue, index = 0) => {
    player().playTrack(queue[index], queue, index)
    await nextTick(10)
  }

  beforeEach(() => {
    let id = 0
    stored = []
    disk.readFiles.mockImplementation(async (owner) => stored.filter((record) => record.owner === owner))
    disk.storeFile.mockImplementation(async (owner, file) => {
      id += 1
      stored.push({ id, owner, name: file.name, size: file.size, file })
      return id
    })
    disk.deleteFile.mockImplementation(async (gone) => { stored = stored.filter((record) => record.id !== gone) })
    let url = 0
    URL.createObjectURL = vi.fn(() => { url += 1; return `blob:http://localhost/${url}` })
    URL.revokeObjectURL = vi.fn()

    requests = []
    apiClient.defaults.adapter = async (config) => {
      requests.push([config.url, config.data && JSON.parse(config.data)])
      return { data: { playCount: 1, queue: [] }, status: 200, headers: {}, config }
    }
    FakeAudio.all = []
    player().registerAudioElement(createMediaElement(new FakeAudio(), new YouTubeMedia({ load: () => new Promise(() => {}) })))
    ;[first] = FakeAudio.all
    useAuthStore.setState({ user: { _id: 'sam' } })
    useLocalSongsStore.setState({ owner: '', songs: undefined, error: '' })
  })

  afterEach(async () => {
    player().resetPlayback()
    player().registerAudioElement(null)
    await nextTick(5)
    apiClient.defaults.adapter = adapter
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    delete navigator.storage
    useAuthStore.setState({ user: null })
  })

  it.each([
    ['Atif_Aslam - Aadat.mp3', 'Aadat', 'Atif Aslam'],
    ['A - B - live.m4a', 'B - live', 'A'],
    ['02 Aadat.MP3', '02 Aadat', 'Your file'],
  ])('reads the name %s', (name, title, artistName) => {
    expect(readName(name)).toEqual({ title, artistName })
  })

  it('play without one question to the server, one after the other on a locked phone', async ({ onTestFinished }) => {
    await files().load()
    await files().add([mp3('one.mp3'), mp3('two.mp3')])
    const [two, one] = files().songs
    await play([one, two])
    expect(first).toMatchObject({ src: one.fileUrl, paused: false })

    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    onTestFinished(() => { delete document.hidden })
    first.playedTo(99)
    first.end()
    await nextTick(10)

    expect(FakeAudio.all.filter(({ src, paused }) => src && !paused).map(({ src }) => src)).toEqual([two.fileUrl])
    expect(requests).toEqual([])
  })

  // With "paused" for a moment, the page paused the song that had just begun, and both went on like that without an end.
  it('are playing from the moment of the tap', async () => {
    await files().load()
    await files().add([mp3('one.mp3')])

    player().playTrack(files().songs[0])
    expect(player().isPlaying).toBe(true)

    await nextTick(10)
    first.pause()
    await nextTick(10)
    player().playTrack(files().songs[0])
    expect(player().isPlaying).toBe(true)
  })

  it('say so, when this device cannot play them', async ({ onTestFinished }) => {
    const told = []
    const listen = ({ detail }) => told.push(detail.message)
    window.addEventListener('toast', listen)
    onTestFinished(() => window.removeEventListener('toast', listen))
    await files().load()
    await files().add([mp3('one.ogg')])
    vi.spyOn(first, 'play').mockRejectedValue(new DOMException('no', 'NotSupportedError'))

    await play([files().songs[0]])

    expect(told).toEqual(['This device cannot play "one".'])
    expect(player().isPlaying).toBe(false)
  })

  it('stay out of the queue that the server keeps', async () => {
    await files().load()
    await files().add([mp3('one.mp3')])
    await play([files().songs[0], online(1), online(2)], 2)

    expect(requests.find(([url]) => url === '/queue/set')[1]).toEqual({ queue: [online(1)._id, online(2)._id], currentIndex: 1 })
  })

  it('are only added when they are music and not here yet', async () => {
    await files().load()
    const answer = await files().add([mp3('one.mp3'), mp3('one.mp3'), new File(['x'], 'photo.jpg', { type: 'image/jpeg' }), new File(['x'], 'two.m4a')])

    expect(answer).toEqual({ added: 2, twice: 1, refused: 1, isFull: false })
    expect(files().songs.map(({ title }) => title)).toEqual(['two', 'one'])
  })

  it('that had room stay, when the phone is full', async () => {
    await files().load()
    const { storeFile } = disk
    const store = storeFile.getMockImplementation()
    storeFile.mockImplementationOnce(store).mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))

    expect(await files().add([mp3('one.mp3'), mp3('two.mp3'), mp3('three.mp3')])).toMatchObject({ added: 1, isFull: true })
    expect(files()).toMatchObject({ isAdding: false })
    expect(files().songs).toHaveLength(1)
  })

  it('belong to one user, and all demos share theirs', async () => {
    await files().load()
    await files().add([mp3('one.mp3')])

    useAuthStore.setState({ user: { _id: 'demo-1', isDemo: true } })
    await files().load()
    expect(files().songs).toEqual([])
    await files().add([mp3('demo.mp3')])

    useAuthStore.setState({ user: { _id: 'sam' } })
    await files().load()
    expect(files().songs.map(({ title }) => title)).toEqual(['one'])

    useAuthStore.setState({ user: { _id: 'demo-2', isDemo: true } })
    await files().load()
    expect(files().songs.map(({ title }) => title)).toEqual(['demo'])
  })

  it('leave the player too, when they are removed', async () => {
    await files().load()
    await files().add([mp3('one.mp3'), mp3('two.mp3')])
    const [two, one] = files().songs
    await play([one, two])

    await files().remove(one)

    expect(files().songs).toEqual([two])
    expect(player().currentTrack.title).toBe('two')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(one.fileUrl)
  })

  it('ask the browser to keep them, and work where it cannot', async () => {
    const persist = vi.fn().mockRejectedValue(new Error('no'))
    Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true })
    await files().load()

    expect(await files().add([mp3('one.mp3')])).toMatchObject({ added: 1 })
    expect(persist).toHaveBeenCalled()
  })

  it('say why, when the browser has no storage, and try again at the next visit', async () => {
    disk.readFiles.mockRejectedValueOnce(new Error('private'))
    await files().load()
    expect(files()).toMatchObject({ songs: [], error: expect.stringContaining('private window') })

    await files().load()
    expect(files()).toMatchObject({ songs: [], error: '' })
  })
})
