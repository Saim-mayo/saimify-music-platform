export const nextTick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

const until = (target, type) => new Promise((resolve) => target.addEventListener(type, resolve, { once: true }))

// An <audio> element that does what browsers do, without a sound. Time only moves when a test says so.
export class FakeAudio extends EventTarget {
  static all = []
  // The end of the address of a file that does not come. Chrome sends the event "error" and then refuses play(), Safari
  // does it the other way round.
  static missing = ''
  static isSafari = false

  src = ''
  currentTime = 0
  duration = NaN
  paused = true
  readyState = 0
  error = null
  volume = 1
  muted = false
  isRefused = false
  loads = 0
  #events = [] // on their way to those who listen

  constructor() {
    super()
    FakeAudio.all.push(this)
  }

  cloneNode() { return new FakeAudio() }
  emit(type) { this.dispatchEvent(new Event(type)) }
  #emitLater(...types) { this.#events.push(...types.map((type) => setTimeout(() => this.emit(type)))) }

  removeAttribute(name) { if (name === 'src') this.src = '' }

  load() {
    this.#events.splice(0).forEach(clearTimeout) // a browser forgets what it wanted to tell about the old song
    this.emit('interrupted')
    this.loads += 1
    this.error = null
    this.currentTime = 0
    this.paused = true
    this.readyState = this.src ? 4 : 0
    this.duration = this.src ? 100 : NaN
  }

  async play() {
    if (this.isRefused) throw Object.assign(new Error('no tap'), { name: 'NotAllowedError' })
    this.paused = false
    if (FakeAudio.missing && this.src.endsWith(FakeAudio.missing)) await this.#fail()
    this.#emitLater('play', ...(this.readyState >= 3 ? ['playing'] : []))
    await Promise.race([until(this, 'playing'), this.interrupted()])
  }

  async #fail() {
    const { loads } = this
    await nextTick()
    if (loads !== this.loads) throw new DOMException('The play() request was interrupted', 'AbortError')
    this.error = { code: 4 }
    if (FakeAudio.isSafari) setTimeout(() => this.emit('error'))
    else this.emit('error')
    throw new DOMException('Failed to load because no supported source was found.', 'NotSupportedError')
  }

  // How a play() ends that still waits for the sound, when load() or pause() come first.
  async interrupted() {
    await until(this, 'interrupted')
    throw new DOMException('The play() request was interrupted', 'AbortError')
  }

  pause() {
    if (this.paused) return
    this.paused = true
    this.emit('interrupted')
    this.#emitLater('pause')
  }

  // The song has played until here.
  playedTo(seconds) {
    this.currentTime = seconds
    this.emit('timeupdate')
  }

  // What a browser does at the end of a song.
  end() {
    this.currentTime = this.duration
    this.paused = true
    this.emit('pause')
    this.emit('ended')
  }
}
