// The official YouTube player with the face of an <audio> element: the same
// methods, properties and events, as far as the player of Saimify uses them.
// Rules of YouTube: the video is visible, and it does not play in the background.

const API_URL = 'https://www.youtube.com/iframe_api'
const PREFIX = 'youtube:'
// The code of our own for "the player did not come". Those of YouTube, for a video, begin with 2.
export const NO_PLAYER = 0
const TICK_MS = 250
// After a longer break nobody expects the music to go on by itself.
const SHORT_BREAK_MS = 10 * 60 * 1000

export const isYouTubeUrl = (url) => String(url || '').startsWith(PREFIX)

let apiPromise = null

const loadApi = () => {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (apiPromise) return apiPromise

  apiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    window.onYouTubeIframeAPIReady = () => resolve(window.YT)
    script.src = API_URL
    script.onerror = () => {
      // The next try loads it again.
      apiPromise = null
      script.remove()
      reject(new Error('The YouTube player could not be loaded'))
    }
    document.head.appendChild(script)
  })
  return apiPromise
}

export class YouTubeMedia extends EventTarget {
  constructor({ load = loadApi } = {}) {
    super()
    this.loadApi = load
    this.host = null
    this.player = null
    this.isReady = false
    this.isCreating = false
    this.videoId = ''
    this.loadedId = ''
    this.startAt = 0
    this.wantsPlay = false
    this.hasStarted = false
    this.error = null
    this.timer = null
    this.knownDuration = 0
    this.leftAt = 0
    this._volume = 1
    this._muted = false

    // Not there in the tests that run in plain Node.
    globalThis.document?.addEventListener('visibilitychange', () => {
      if (document.hidden) this.leave()
      else this.comeBack()
    })
  }

  // No sound from a video that nobody sees.
  leave() {
    if (!this.wantsPlay) return
    this.pause()
    this.leftAt = Date.now()
  }

  // The video is in its place on the page again, so it may go on by itself.
  comeBack() {
    if (!this.leftAt) return
    const wasShort = Date.now() - this.leftAt < SHORT_BREAK_MS
    this.leftAt = 0
    if (wasShort) this.play()
    this.emit('returned')
  }

  // The element of the page the video is shown in.
  setHost(element) {
    // The admin pages have no video. Its frame goes with the element, so the
    // next one gets a new player.
    if (element !== this.host && this.player) {
      this.pause()
      this.player.destroy?.()
      this.player = null
      this.isReady = false
      this.loadedId = ''
    }
    this.host = element
    if (element && this.videoId) this.sync()
  }

  // Loads the player before the first tap. Loading takes seconds, and a phone
  // starts a video more surely when the player is already there at the tap.
  prepare() {
    this.create()
  }

  get src() {
    return this.videoId ? PREFIX + this.videoId : ''
  }

  set src(url) {
    const videoId = isYouTubeUrl(url) ? url.slice(PREFIX.length) : ''
    this.stop()
    this.videoId = videoId
    this.emit('srcchange')
  }

  get currentSrc() {
    return this.src
  }

  get paused() {
    return !this.wantsPlay
  }

  get readyState() {
    return this.isLoaded() ? 1 : 0
  }

  get duration() {
    return this.isLoaded() ? Number(this.player.getDuration()) || 0 : 0
  }

  get currentTime() {
    return this.isLoaded() ? Number(this.player.getCurrentTime()) || 0 : this.startAt
  }

  set currentTime(value) {
    const seconds = Math.max(0, Number(value) || 0)
    if (!this.isLoaded()) {
      this.startAt = seconds
      return
    }
    this.player.seekTo(seconds, true)
    setTimeout(() => this.emit('seeked'), 0)
  }

  get volume() {
    return this._volume
  }

  set volume(value) {
    this._volume = value
    if (this.isReady) this.player.setVolume(Math.round(value * 100))
  }

  get muted() {
    return this._muted
  }

  set muted(value) {
    this._muted = value
    if (!this.isReady) return
    if (value) this.player.mute()
    else this.player.unMute()
  }

  play() {
    if (!this.videoId) return Promise.resolve()
    const wasPlaying = this.wantsPlay
    this.wantsPlay = true
    // Like <audio>: "play" at once, "playing" when there is sound.
    if (!wasPlaying) this.emit('play')
    this.sync()
    return Promise.resolve()
  }

  pause() {
    if (!this.wantsPlay) return
    if (this.isLoaded()) this.player.pauseVideo()
    this.showPaused()
  }

  showPaused() {
    if (!this.wantsPlay) return
    this.wantsPlay = false
    this.stopTicking()
    this.emit('pause')
  }

  // Nothing is fetched here: play() does that. Only after an error the video is
  // forgotten, so that play() loads it again.
  load() {
    if (this.error) this.loadedId = ''
    this.error = null
  }

  removeAttribute(name) {
    if (name === 'src') this.src = ''
  }

  isLoaded() {
    return this.isReady && Boolean(this.videoId) && this.loadedId === this.videoId
  }

  emit(type) {
    this.dispatchEvent(new Event(type))
  }

  stop() {
    this.wantsPlay = false
    this.stopTicking()
    if (this.isReady && this.loadedId) this.player.stopVideo()
    this.loadedId = ''
    this.startAt = 0
    this.knownDuration = 0
    this.leftAt = 0
    this.error = null
  }

  // Brings the player of YouTube to what was asked for last.
  sync() {
    if (!this.player) {
      this.create()
      return
    }
    if (!this.isReady || !this.videoId) return

    if (this.loadedId !== this.videoId) {
      this.loadedId = this.videoId
      this.hasStarted = false
      const video = { videoId: this.videoId, startSeconds: this.startAt }
      if (this.wantsPlay) this.player.loadVideoById(video)
      else this.player.cueVideoById(video)
      return
    }
    if (this.wantsPlay) this.player.playVideo()
  }

  create() {
    if (this.player || this.isCreating || !this.host) return
    this.isCreating = true

    this.loadApi()
      .then((YT) => {
        // YouTube replaces this element with its frame, so React does not own it.
        const target = document.createElement('div')
        this.host.replaceChildren(target)
        this.player = new YT.Player(target, {
          width: '100%',
          height: '100%',
          playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
          events: {
            onReady: () => {
              this.isReady = true
              this.volume = this._volume
              this.muted = this._muted
              this.sync()
            },
            onStateChange: (event) => this.onState(event.data),
            onError: (event) => this.fail(event.data),
            onAutoplayBlocked: () => this.pause(),
          },
        })
      })
      .catch(() => this.fail(NO_PLAYER))
      .finally(() => {
        this.isCreating = false
      })
  }

  // -1 not started, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
  onState(state) {
    if (!this.videoId) return

    if (state === 1) {
      this.hasStarted = true
      // Started by a key of the browser or of the phone while nobody sees the video.
      if (document.hidden) {
        this.player.pauseVideo()
        return
      }
      // Also when the button inside the video was used.
      if (!this.wantsPlay) {
        this.wantsPlay = true
        this.emit('play')
      }
      this.emit('playing')
      this.startTicking()
    } else if (state === 3) {
      this.emit('waiting')
    } else if (state === 2) {
      // YouTube answers late: a "paused" before the new video has started
      // belongs to the one before. And no command back: the video has stopped
      // by itself, a late pauseVideo() could stop what was started meanwhile.
      if (this.hasStarted) this.showPaused()
    } else if (state === 0) {
      this.wantsPlay = false
      this.stopTicking()
      this.emit('ended')
    }
  }

  fail(code) {
    if (!this.videoId) return
    this.stopTicking()
    this.error = { code }
    this.emit('error')
  }

  startTicking() {
    if (this.timer) return
    this.timer = setInterval(() => {
      const duration = this.duration
      if (duration > 0 && duration !== this.knownDuration) {
        this.knownDuration = duration
        this.emit('loadedmetadata')
      }
      this.emit('timeupdate')
    }, TICK_MS)
  }

  stopTicking() {
    clearInterval(this.timer)
    this.timer = null
  }
}

export const youtubeMedia = new YouTubeMedia()
