import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'
import { apiClient } from '@/api'
import { FakeAudio, nextTick } from '@/test/fakeAudio'
import { createMediaElement } from './mediaElement'
import { usePlayerStore } from './playerStore'
import { YouTubeMedia } from './youtubeMedia'

vi.mock('@/api/wakeServer', () => ({ waitForServer: async () => {} }))

const [one, two, three, four] = [1, 2, 3, 4].map((n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Song ${n}` }))
const isGone = (song) => `"${song.title}" is not in Saimify any more.`

describe('a song that cannot be played', () => {
  const { adapter } = apiClient.defaults
  const store = () => usePlayerStore.getState()
  // What the server says to the question for a song. Without an entry it may be played.
  let answers
  let messages
  const onToast = ({ detail }) => messages.push(detail.message)
  const refuse = (song, { status = 404, message = 'Song not found', after = 0 } = {}) => { answers[song._id] = { status, message, after } }

  const play = (queue, index = 0) => store().playTrack(queue[index], queue, index)
  const now = () => `${store().currentTrack?.title}${store().isPlaying ? '' : ', silent'}`
  const heard = (title) => vi.waitFor(() => expect(now()).toBe(title))
  const calm = () => nextTick(60) // longer than everything that is still on its way

  beforeEach(() => {
    answers = {}
    messages = []
    window.addEventListener('toast', onToast)
    apiClient.defaults.adapter = async (config) => {
      const answer = answers[config.url.split('/can-stream/')[1]]
      if (!answer) return { data: { playCount: 1, queue: [one, two, three, four] }, status: 200, headers: {}, config }
      await nextTick(answer.after)
      throw new AxiosError('failed', 'ERR', config, null, { status: answer.status, data: { message: answer.message } })
    }
    Object.assign(FakeAudio, { all: [], missing: '', isSafari: false })
    store().registerAudioElement(createMediaElement(new FakeAudio(), new YouTubeMedia({ load: () => new Promise(() => {}) })))
  })

  afterEach(async () => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
    store().resetPlayback()
    store().registerAudioElement(null)
    usePlayerStore.setState({ repeatEnabled: false, shuffleEnabled: false })
    await nextTick()
    window.removeEventListener('toast', onToast)
    apiClient.defaults.adapter = adapter
    vi.restoreAllMocks()
  })

  it('is passed on the way forward and on the way back', async () => {
    refuse(two)
    play([one, two, three])
    await heard('Song 1')

    store().skipNext()
    await heard('Song 3')
    store().togglePlay()
    store().togglePlay()
    store().skipPrevious()
    await heard('Song 1')
    store().skipNext()
    await heard('Song 3')
    expect(messages).toEqual([isGone(two)])
  })

  it('leads to the next one when it is met for the first time on the way back', async () => {
    refuse(two)
    play([one, two, three], 2)
    await heard('Song 3')

    await store().skipPrevious()
    await heard('Song 3')
    await store().skipPrevious()
    await heard('Song 1')
  })

  describe('together with another one at the end of the queue', () => {
    beforeEach(async () => {
      refuse(three)
      refuse(four)
      play([one, two, three, four], 1)
      await heard('Song 2')
      store().skipNext()
      await heard('Song 4, silent')
      await calm()
    })

    it('leaves the way back open', async () => {
      store().skipPrevious()
      await heard('Song 2')
      store().skipPrevious()
      await heard('Song 1')
      expect(messages).toEqual([isGone(three), isGone(four)])
    })

    // Otherwise the key would do nothing, and nobody would know why.
    it('is tried again by "next", after the way back', async () => {
      store().skipPrevious()
      await heard('Song 2')
      answers = {}

      store().skipNext()
      await heard('Song 3')
    })

    it('is tried again when play brings the last one back', async () => {
      answers = {}
      store().togglePlay()
      await heard('Song 4')

      store().skipPrevious()
      await heard('Song 3')
    })
  })

  it('is not drawn a second time by shuffle', async () => {
    refuse(two)
    refuse(three)
    play([one, two, three, four])
    await heard('Song 1')
    usePlayerStore.setState({ shuffleEnabled: true })
    // It draws Song 2, then Song 3, then the last one of those that are left.
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValueOnce(0.99).mockReturnValue(0)

    await store().skipNext()

    await heard('Song 1')
    expect(messages).toEqual([isGone(two), isGone(three)])
  })

  it.each([[false], [true]])('ends the music when it was the last one that is left, repeated: %s', async (repeatEnabled) => {
    ;[one, two, three].forEach((song) => refuse(song))
    usePlayerStore.setState({ repeatEnabled })
    play([one, two, three])

    await heard('Song 3, silent')
    await calm()
    expect(now()).toBe('Song 3, silent')
    expect(messages).toEqual([isGone(one), isGone(two), isGone(three)])

    // Nothing was heard at all, so it can have been the connection. The next press tries again.
    answers = {}
    store().skipPrevious()
    await heard('Song 2')
  })

  it('gets a new try when somebody chooses it', async () => {
    refuse(two)
    play([one, two, three])
    await heard('Song 1')
    store().skipNext()
    await heard('Song 3')
    answers = {}

    play([one, two, three], 1)
    await heard('Song 2')
    store().skipNext()
    await heard('Song 3')
    store().skipPrevious()
    await heard('Song 2')
  })

  it('gets a new try when somebody puts it into the queue', async () => {
    refuse(two)
    play([one, two, three])
    await heard('Song 1')
    store().skipNext()
    await heard('Song 3')
    store().skipPrevious()
    await heard('Song 1')
    answers = {}

    await store().enqueueTrack(two._id)
    store().skipNext()
    await heard('Song 2')
  })

  it('gets a new try after the music was stopped, also in the old queue', async () => {
    refuse(two)
    play([one, two, three])
    await heard('Song 1')
    store().skipNext()
    await heard('Song 3')
    answers = {}

    store().resetPlayback()
    store().setQueue([one, two, three])
    usePlayerStore.setState({ currentTrack: store().queue[0] })
    store().togglePlay()
    await heard('Song 1')
    store().skipNext()
    await heard('Song 2')
  })

  it('does not touch the song that was chosen while the question for it was on its way', async () => {
    refuse(one, { after: 40 })
    play([one, two, three, four])
    await nextTick(5)
    play([one, two, three, four], 2)
    await heard('Song 3')
    await calm()

    expect(now()).toBe('Song 3')
    expect(messages).toEqual([])
  })

  it('stays when it is only not allowed today: the next one would not be either', async () => {
    refuse(two, { status: 403, message: 'Daily limit reached' })
    play([one, two, three])
    await heard('Song 1')

    await store().skipNext()
    await calm()

    expect(now()).toBe('Song 2, silent')
    expect(messages).toEqual(['Daily limit reached'])
  })

  it('is passed on a locked phone every evening, not only on the first one', async () => {
    refuse(two)
    const evening = async () => {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true })
      play([one, two, three])
      await heard('Song 1')
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      FakeAudio.all.find(({ paused }) => !paused).end()
      // A locked phone does not ask first. The file is not there, and the browser says so.
      const audio = await vi.waitFor(() => {
        const found = FakeAudio.all.find(({ src }) => src.endsWith(two._id))
        expect(found).toBeDefined()
        return found
      })
      await nextTick(10)
      audio.error = { code: 4 }
      audio.emit('error')
      await heard('Song 3')
    }

    await evening()
    await evening()
    expect(messages).toEqual([isGone(two), isGone(two)])
  })

  describe.each([['Chrome', false], ['Safari', true]])('and whose file does not come, as %s tells it', (name, isSafari) => {
    beforeEach(() => { Object.assign(FakeAudio, { missing: two._id, isSafari }) })

    it('is passed on a locked phone when it was taken away', async () => {
      refuse(two)
      play([one, two, three])
      await heard('Song 1')
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })

      FakeAudio.all.find(({ paused }) => !paused).end()

      await heard('Song 3')
      expect(messages).toEqual([isGone(two)])
    })

    it('gets a second try, and then the player says so', async () => {
      play([one, two, three], 1)

      await vi.waitFor(() => expect(messages).toEqual(['This song cannot be played right now.']))
      expect(now()).toBe('Song 2, silent')
      expect(FakeAudio.all[0].loads).toBe(3) // empty, the first try and the second one
    })
  })

  // A school, an office or a blocker: then no video plays, and the whole queue would run through.
  it('has no fault when YouTube cannot be reached: the music stops there, and play tries it again', async () => {
    const load = vi.fn(async () => { throw new Error('blocked') })
    const youtube = new YouTubeMedia({ load })
    youtube.setHost(document.createElement('div'))
    store().registerAudioElement(createMediaElement(new FakeAudio(), youtube))
    const videos = [5, 6].map((n) => ({ _id: `688219d7e7af17ff2a2ee95${n}`, title: `Video ${n}`, source: 'youtube', youtubeId: `video-id-0${n}` }))
    const noYouTube = 'YouTube cannot be reached. Check your internet, or whether this network blocks YouTube.'

    play([...videos, one])
    await vi.waitFor(() => expect(messages).toEqual([noYouTube]))
    await calm()
    expect(now()).toBe('Video 5, silent')

    store().togglePlay()
    await vi.waitFor(() => expect(messages).toEqual([noYouTube, noYouTube]))
    expect(load).toHaveBeenCalledTimes(2)
    expect(now()).toBe('Video 5, silent')
  })
})
