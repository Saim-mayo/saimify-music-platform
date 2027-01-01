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

// How a browser tells that a file makes no sound. The order is not the same in every browser. And when the sound is
// damaged, play() says nothing at all: it waits until something else is loaded.
const FAILURES = ['the event comes first', 'the answer of play() comes first', 'only the event comes']

describe('songs of this device', () => {
  const { adapter } = apiClient.defaults
  const { createObjectURL, revokeObjectURL } = URL
  const files = () => useLocalSongsStore.getState()
  const player = () => usePlayerStore.getState()
  const heard = () => FakeAudio.all.filter(({ src, paused }) => src && !paused).map(({ src }) => src)
  const online = (n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Song ${n}` })
  let requests
  let stored
  let first

  const play = async (queue, index = 0) => {
    player().playTrack(queue[index], queue, index)
    await nextTick(10)
  }

  // A busy computer needs longer, so this waits until it is true. And it looks again a moment later: the late answer of
  // an old try must not change it.
  const becomes = async (check) => {
    await vi.waitFor(check, { interval: 5 })
    await nextTick(10)
    check()
  }

  const breakFor = (isBroken, failure) => {
    const { play: playWell } = FakeAudio.prototype
    const playing = vi.spyOn(FakeAudio.prototype, 'play').mockImplementation(async function playOrFail() {
      const { src } = this
      if (!isBroken(src)) return playWell.call(this)
      const fail = () => {
        if (this.src !== src) return // load() of another song takes the event away
        this.error = { code: 4 }
        this.emit('error')
      }
      this.paused = false
      if (failure === FAILURES[0]) fail()
      else setTimeout(fail)
      if (failure === FAILURES[2]) return this.interrupted()
      throw new DOMException('no', 'NotSupportedError')
    })
    return () => playing.mockRestore()
  }

  const listenToToasts = (onTestFinished) => {
    const told = []
    const listen = ({ detail }) => told.push(detail.message)
    window.addEventListener('toast', listen)
    onTestFinished(() => window.removeEventListener('toast', listen))
    return told
  }

  const lock = (onTestFinished) => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    onTestFinished(() => { delete document.hidden })
  }

  beforeEach(() => {
    let id = 0
    stored = []
    disk.readFiles.mockImplementation(async () => [...stored])
    disk.storeFile.mockImplementation(async (entry) => {
      id += 1
      // A browser keeps a copy of its own.
      stored.push({ ...entry, id, file: new File([entry.file], entry.name) })
      return stored.at(-1)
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
    useAuthStore.setState({ user: { _id: 'sam' }, initialized: true, serverError: false })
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
    ['01 - Aadat.mp3', 'Aadat', 'Your file'],
    ['03. Atif Aslam - Aadat.mp3', 'Aadat', 'Atif Aslam'],
    ['3 Peg.MP3', '3 Peg', 'Your file'],
    ['295.mp3', '295', 'Your file'],
    ['295 - Sidhu Moose Wala.mp3', 'Sidhu Moose Wala', '295'],
    ['012 - Atif Aslam - Aadat.mp3', 'Aadat', 'Atif Aslam'],
  ])('reads the name %s', (name, title, artistName) => {
    expect(readName(name)).toEqual({ title, artistName })
  })

  it('play without one question to the server, one after the other on a locked phone', async ({ onTestFinished }) => {
    await files().load()
    await files().add([mp3('one.mp3'), mp3('two.mp3')])
    const [two, one] = files().songs
    await play([one, two])
    expect(first).toMatchObject({ src: one.fileUrl, paused: false })

    lock(onTestFinished)
    first.playedTo(99)
    first.end()
    await nextTick(10)

    expect(heard()).toEqual([two.fileUrl])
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

  describe.each(FAILURES)('that this device cannot play (%s)', (failure) => {
    let told

    beforeEach(async ({ onTestFinished }) => {
      told = listenToToasts(onTestFinished)
      onTestFinished(breakFor((src) => files().songs.some(({ fileUrl, title }) => fileUrl === src && title.startsWith('broken')), failure))
      await files().load()
      await files().add([mp3('two.mp3'), mp3('broken 2.ogg'), mp3('broken 1.ogg'), mp3('one.mp3')])
    })

    it('are skipped, also on a locked phone', async ({ onTestFinished }) => {
      const [one, broken] = files().songs
      await play([one, broken, files().songs.at(-1)])
      lock(onTestFinished)
      first.playedTo(99)
      first.end()

      await becomes(() => {
        expect(told).toEqual(['This device cannot play "broken 1".'])
        expect(player()).toMatchObject({ currentIndex: 2, isPlaying: true })
        expect(heard()).toEqual([files().songs.at(-1).fileUrl])
      })
    })

    it('do not stop the first song of another list, chosen while the server is asked for the next one', async () => {
      const answer = apiClient.defaults.adapter
      let allow
      const asked = new Promise((resolve) => { allow = resolve })
      apiClient.defaults.adapter = async (config) => {
        if (config.url === `/music/can-stream/${online(1)._id}`) await asked
        return answer(config)
      }
      await play([files().songs[1], online(1)])
      await becomes(() => expect(player().currentTrack).toMatchObject(online(1)))

      await play([online(2), online(3)])
      allow()

      await becomes(() => {
        expect(player()).toMatchObject({ isPlaying: true, currentIndex: 0, currentTrack: online(2) })
        expect(heard()).toHaveLength(1)
      })
    })

    // All addresses are new after that, also the one of the file that plays now.
    it('do not stop another file, chosen while all are read again', async () => {
      const [one, broken] = files().songs
      const read = disk.readFiles.getMockImplementation()
      disk.readFiles.mockImplementationOnce(async () => {
        await play([one, broken])
        first.playedTo(7)
        return read()
      })
      await play([broken, one])

      await becomes(() => {
        const { fileUrl } = files().songs[0]
        expect(URL.revokeObjectURL).toHaveBeenCalledWith(one.fileUrl)
        expect(heard()).toEqual([fileUrl])
        expect(first.currentTime).toBe(7)
        expect(player()).toMatchObject({ isPlaying: true, currentTrack: { title: 'one', streamUrl: fileUrl } })
      })
      expect(told).toEqual([])
    })

    it('end the music when there is nothing else, also with repeat', async ({ onTestFinished }) => {
      usePlayerStore.setState({ repeatEnabled: true })
      onTestFinished(() => usePlayerStore.setState({ repeatEnabled: false }))
      await play(files().songs.slice(1, 3))

      await becomes(() => {
        expect(new Set(told)).toEqual(new Set(['This device cannot play "broken 1".', 'This device cannot play "broken 2".']))
        expect(player().isPlaying).toBe(false)
      })
      const { length } = told
      await nextTick(20)
      expect(told).toHaveLength(length)
    })
  })

  // An iPhone can throw the addresses away while the app is closed for a while. The files are still stored.
  describe.each(FAILURES)('whose address has died (%s)', (failure) => {
    let told
    let dead

    beforeEach(async ({ onTestFinished }) => {
      told = listenToToasts(onTestFinished)
      await files().load()
      await files().add([mp3('three.mp3'), mp3('two.mp3'), mp3('one.mp3')])
      await play(files().songs)
      dead = files().songs.map(({ fileUrl }) => fileUrl)
      onTestFinished(breakFor((src) => dead.includes(src), failure))
    })

    it('are read again, and go on where they stopped', async () => {
      first.playedTo(42)
      player().togglePlay()
      await nextTick(10)
      first.error = { code: 2 }
      player().togglePlay()

      await becomes(() => {
        const now = files().songs.map(({ fileUrl }) => fileUrl)
        expect(now.filter((address) => dead.includes(address))).toEqual([])
        expect(heard()).toEqual([now[0]])
        expect(first.currentTime).toBe(42)
        expect(player()).toMatchObject({ isPlaying: true, currentIndex: 0, currentTrack: { title: 'one' } })
        expect(player().queue.map(({ streamUrl }) => streamUrl)).toEqual(now)
        expect(dead.every((address) => URL.revokeObjectURL.mock.calls.flat().includes(address))).toBe(true)
      })
      expect(told).toEqual([])
    })

    it('are read again on a locked phone too, once for all that follow', async ({ onTestFinished }) => {
      lock(onTestFinished)
      disk.readFiles.mockClear()
      for (const title of ['two', 'three']) {
        const playing = FakeAudio.all.find(({ paused }) => !paused)
        playing.playedTo(99)
        playing.end()
        await becomes(() => {
          expect(player()).toMatchObject({ isPlaying: true, currentTrack: { title } })
          expect(dead).not.toContain(player().currentTrack.streamUrl)
          expect(heard()).toEqual([player().currentTrack.streamUrl])
        })
      }
      expect(disk.readFiles).toHaveBeenCalledTimes(1)
      expect(told).toEqual([])
    })

    it('stay silent when somebody has pressed pause before the browser says so', async () => {
      player().skipNext()
      player().togglePlay()
      await nextTick(20)

      expect(player()).toMatchObject({ isPlaying: false, currentTrack: { title: 'two' } })
      expect(heard()).toEqual([])
      expect(told).toEqual([])
    })

    it('say what helps, when the storage does not open either', async () => {
      disk.readFiles.mockRejectedValueOnce(new DOMException('lost', 'UnknownError'))
      player().skipNext()

      await becomes(() => {
        expect(told).toEqual(['Your files cannot be read right now. Close Saimify and open it again.'])
        expect(player()).toMatchObject({ isPlaying: false, currentIndex: 1 })
      })

      // The next tap tries it again.
      player().playTrack(player().currentTrack, player().queue, 1)
      await becomes(() => {
        expect(player()).toMatchObject({ isPlaying: true, currentTrack: { title: 'two' } })
        expect(heard()).toEqual([files().songs[1].fileUrl])
      })
      expect(dead).not.toContain(heard()[0])
    })

    it('are skipped when another tab has removed them', async () => {
      stored = stored.filter((record) => record.name !== 'two.mp3')
      await player().skipNext()

      await becomes(() => {
        expect(told).toEqual(['This device cannot play "two".'])
        expect(player()).toMatchObject({ isPlaying: true, currentTrack: { title: 'three' } })
        expect(files().songs.map(({ title }) => title)).toEqual(['one', 'three'])
      })
    })

    it('do not stop the song that was chosen in between', async () => {
      const read = disk.readFiles.getMockImplementation()
      disk.readFiles.mockImplementationOnce(async () => {
        player().playTrack(online(1))
        await nextTick(5)
        return read()
      })
      await player().skipNext()

      await becomes(() => {
        expect(dead).not.toContain(files().songs[0].fileUrl)
        expect(player()).toMatchObject({ isPlaying: true, currentTrack: online(1) })
        expect(heard()).toHaveLength(1)
      })
      expect(told).toEqual([])
    })
  })

  it('that break in the middle are skipped, and not begun again and again', async ({ onTestFinished }) => {
    const told = listenToToasts(onTestFinished)
    await files().load()
    await files().add([mp3('two.mp3'), mp3('one.mp3')])
    await play(files().songs)
    for (let times = 0; times < 2; times += 1) {
      first.playedTo(60)
      first.error = { code: 3 }
      first.emit('error')
      await becomes(() => expect(first.error).toBeNull()) // loaded again
    }

    await becomes(() => {
      expect(told).toEqual(['This device cannot play "one".'])
      expect(player()).toMatchObject({ isPlaying: true, currentTrack: { title: 'two' } })
    })
  })

  it('stay silent when somebody presses pause while they are read again, and go on from there later', async ({ onTestFinished }) => {
    const told = listenToToasts(onTestFinished)
    await files().load()
    await files().add([mp3('one.mp3')])
    const [before] = files().songs
    await play([before])
    first.playedTo(42)
    const read = disk.readFiles.getMockImplementation()
    disk.readFiles.mockImplementationOnce(async () => {
      player().togglePlay()
      await nextTick(5)
      return read()
    })
    first.error = { code: 2 }
    first.emit('error')
    await becomes(() => {
      expect(player().currentTrack.streamUrl).not.toBe(before.fileUrl)
      expect(player().isPlaying).toBe(false)
      expect(heard()).toEqual([])
    })

    player().togglePlay()
    await becomes(() => {
      expect(heard()).toEqual([files().songs[0].fileUrl])
      expect(first.currentTime).toBe(42)
    })
    expect(told).toEqual([])
  })

  describe('in a queue with songs of the server', () => {
    const saved = () => requests.filter(([url]) => url === '/queue/set').at(-1)[1]
    let one

    beforeEach(async () => {
      await files().load()
      await files().add([mp3('one.mp3')])
      ;[one] = files().songs
    })

    it('stay out of the copy that the server keeps', async () => {
      await play([one, online(1), online(2)], 2)
      expect(saved()).toEqual({ queue: [online(1)._id, online(2)._id], currentIndex: 1 })
    })

    it('leave its place at the song before them', async () => {
      await play([online(1), online(2), one], 1)
      await player().skipNext()
      await nextTick(10)

      expect(player().currentTrack.title).toBe('one')
      expect(saved()).toEqual({ queue: [online(1)._id, online(2)._id], currentIndex: 1 })
    })

    it('do not bring back the last one of the server, when it was removed', async () => {
      await play([one, online(1)])
      requests = []
      await player().removeFromQueue(online(1)._id)
      await nextTick(10)

      expect(requests.map(([url]) => url)).toEqual(['/queue/clear'])
      expect(player().queue).toHaveLength(1)
    })

    it.each([
      ['the only file is removed', () => files().remove(one), () => [one], []],
      ['the player is stopped while only files play', () => player().clearPlaybackQueue(), () => [one], []],
      ['the player is stopped with a song of the server in it', () => player().clearPlaybackQueue(), () => [one, online(1)], ['/queue/clear']],
    ])('end with the saved queue as it should be, when %s', async (name, end, queue, asked) => {
      await play(queue())
      requests = []
      await end()
      await nextTick(10)

      expect(player()).toMatchObject({ queue: [], currentTrack: null })
      expect(requests.map(([url]) => url)).toEqual(asked)
    })
  })

  it('are only added when they are music and not here yet', async () => {
    await files().load()
    const answer = await files().add([mp3('one.mp3'), mp3('one.mp3'), new File(['x'], 'photo.jpg', { type: 'image/jpeg' }), new File(['x'], 'two.m4a')])

    expect(answer).toEqual({ added: 2, twice: 1, refused: 1, failed: 0, isFull: false })
    expect(files().songs.map(({ title }) => title)).toEqual(['two', 'one'])
  })

  it('come into the list in groups, because a long list takes time to draw', async ({ onTestFinished }) => {
    await files().load()
    let drawn = 0
    onTestFinished(useLocalSongsStore.subscribe((now, before) => { if (now.songs !== before.songs) drawn += 1 }))

    const many = Array.from({ length: 60 }, (_, number) => mp3(`song ${number}.mp3`))

    // Also one that is only waiting for the list is known already.
    expect(await files().add([...many, many.at(-1)])).toMatchObject({ added: 60, twice: 1 })
    expect(files().songs).toHaveLength(60)
    expect(files().songs.slice(0, 2).map(({ title }) => title)).toEqual(['song 59', 'song 58'])
    expect(drawn).toBeLessThan(15)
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

  it('without those that could not be read, the others are added', async () => {
    await files().load()
    disk.storeFile.mockRejectedValueOnce(new DOMException('locked', 'NotReadableError'))
    const deleted = mp3('gone.mp3', 0)

    expect(await files().add([mp3('one.mp3'), deleted, mp3('two.mp3')])).toMatchObject({ added: 1, failed: 2, isFull: false })
    expect(files().songs.map(({ title }) => title)).toEqual(['two'])
    expect(stored).toHaveLength(1)
  })

  it('from another tab are there at the next visit, and the known ones play on', async () => {
    await files().load()
    await files().add([mp3('one.mp3')])
    const [one] = files().songs
    stored.push({ id: 9, owner: 'sam', name: 'two.mp3', size: 3, file: mp3('two.mp3') })

    await files().load()
    expect(files().songs.map(({ title }) => title)).toEqual(['two', 'one'])
    expect(files().songs[1]).toBe(one)
    expect(await files().add([mp3('two.mp3')])).toMatchObject({ added: 0, twice: 1 })
  })

  it('stand in the list once, when the page is opened while they are stored', async () => {
    await files().load()
    const store = disk.storeFile.getMockImplementation()
    disk.storeFile.mockImplementationOnce(async (entry) => {
      const record = await store(entry)
      await files().load()
      return record
    })

    await files().add([mp3('one.mp3')])
    expect(files().songs.map(({ title }) => title)).toEqual(['one'])
  })

  it('are not added any more, and nothing is told, when the user has left', async () => {
    await files().load()
    const store = disk.storeFile.getMockImplementation()
    disk.storeFile.mockImplementationOnce(async (entry) => {
      useAuthStore.setState({ user: { _id: 'kim' } })
      return store(entry)
    })

    expect(await files().add([mp3('one.mp3'), mp3('two.mp3')])).toBeNull()
    expect(stored.map(({ name, owner }) => [name, owner])).toEqual([['one.mp3', 'sam']])
    expect(files()).toMatchObject({ isAdding: false, songs: undefined })
  })

  it('play from the copy of the browser, so the chosen file may go', async () => {
    await files().load()
    const chosen = mp3('one.mp3')
    await files().add([chosen])

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.createObjectURL).toHaveBeenCalledWith(stored[0].file)
    expect(stored[0].file).not.toBe(chosen)
  })

  it('belong to one user', async () => {
    await files().load()
    await files().add([mp3('one.mp3')])
    const [{ fileUrl }] = files().songs

    // Gone in the same moment, not when the next user looks at the list.
    useAuthStore.setState({ user: null })
    expect(files()).toMatchObject({ songs: undefined, owner: '' })
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(fileUrl)

    useAuthStore.setState({ user: { _id: 'kim' } })
    await files().load()
    expect(files().songs).toEqual([])

    useAuthStore.setState({ user: { _id: 'sam' } })
    await files().load()
    expect(files().songs.map(({ title }) => title)).toEqual(['one'])
  })

  describe('of a demo', () => {
    const demo = { _id: 'demo-1', isDemo: true }
    const names = () => stored.map(({ name }) => name)
    const theServerSays = async (answer) => {
      useAuthStore.setState({ initialized: true, serverError: false, ...answer })
      await nextTick(5)
    }

    beforeEach(async () => {
      await files().load()
      await files().add([mp3('sam.mp3')])
      useAuthStore.setState({ user: demo })
      await files().load()
      await files().add([mp3('demo.mp3')])
      expect(names()).toEqual(['sam.mp3', 'demo.mp3'])
    })

    it('are deleted when it ends, and those of an account stay', async () => {
      await theServerSays({ user: null })
      expect(names()).toEqual(['sam.mp3'])
    })

    // The page was closed while the demo ran. A new page knows nobody, until the server has answered.
    describe('at the next visit', () => {
      beforeEach(async () => {
        const both = stored
        useAuthStore.setState({ user: null, initialized: false })
        await nextTick(5)
        stored = both
      })

      it.each([
        ['nobody is logged in any more', null],
        ['somebody starts a new one', { _id: 'demo-2', isDemo: true }],
        ['somebody logs in with an account', { _id: 'kim' }],
      ])('are deleted when it is over and %s', async (name, user) => {
        await theServerSays({ user })
        expect(names()).toEqual(['sam.mp3'])
      })

      it('stay when it still runs', async () => {
        await theServerSays({ user: demo })
        await files().load()

        expect(files().songs.map(({ title }) => title)).toEqual(['demo'])
        expect(names()).toEqual(['sam.mp3', 'demo.mp3'])
      })

      it('stay until the server has answered', async () => {
        await theServerSays({ serverError: true })
        expect(names()).toEqual(['sam.mp3', 'demo.mp3'])

        await theServerSays({})
        expect(names()).toEqual(['sam.mp3'])
      })
    })

    it('stay when an old tab looks at its own files, which still shows the user from before', async () => {
      const both = stored
      await theServerSays({ user: { _id: 'sam' } })
      stored = both // started in another tab since then
      await files().load()

      expect(files().songs.map(({ title }) => title)).toEqual(['sam'])
      expect(names()).toEqual(['sam.mp3', 'demo.mp3'])
    })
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

  it('are added while a browser still asks its user about that', async () => {
    Object.defineProperty(navigator, 'storage', { value: { persist: () => new Promise(() => {}) }, configurable: true })
    await files().load()

    expect(await files().add([mp3('one.mp3')])).toMatchObject({ added: 1 })
  })

  it('say what helps, when the storage does not open, and try again at the next visit', async () => {
    disk.readFiles.mockRejectedValueOnce(new Error('private'))
    await files().load()
    expect(files()).toMatchObject({ songs: [], error: 'Your files cannot be read right now. Close Saimify and open it again. A private window keeps no files.' })

    await files().load()
    expect(files()).toMatchObject({ songs: [], error: '' })
  })

  it('are read again before others are added, when that did not work before', async () => {
    stored = [{ id: 7, owner: 'sam', name: 'one.mp3', size: 3, file: mp3('one.mp3') }]
    disk.readFiles.mockRejectedValueOnce(new Error('cut'))
    await files().load()

    expect(await files().add([mp3('one.mp3'), mp3('two.mp3')])).toMatchObject({ added: 1, twice: 1 })
    expect(files().songs.map(({ title }) => title)).toEqual(['two', 'one'])
  })
})
