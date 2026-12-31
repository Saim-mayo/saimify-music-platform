export const nextTick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

// An <audio> element that does what browsers do, without a sound. Time only moves when a test says so.
export class FakeAudio extends EventTarget {
  static all = []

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
  #waiting

  constructor() {
    super()
    FakeAudio.all.push(this)
  }

  cloneNode() { return new FakeAudio() }
  emit(type) { this.dispatchEvent(new Event(type)) }

  removeAttribute(name) { if (name === 'src') this.src = '' }

  load() {
    clearTimeout(this.#waiting) // a browser forgets what it wanted to tell about the old song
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
    await nextTick()
    this.emit('play')
    if (this.readyState >= 3) this.emit('playing')
  }

  pause() {
    if (this.paused) return
    this.paused = true
    this.#waiting = setTimeout(() => this.emit('pause'))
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
