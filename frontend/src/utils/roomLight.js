// The light of the room: two layers. One is on, the other one waits for the next song.
// It is not React state: while a finger moves, the light changes with every frame.
const LAMP = [[62, 0.14], [20, 0.14], [42, 0.1]]

let layers = null
let painted = []
let on = 0
let shown = LAMP
let glow = LAMP

const paint = (index, tones) => {
  if (painted[index] === tones) return
  painted[index] = tones
  for (let i = 0; i < 3; i += 1) {
    const [hue, chroma] = tones[i] || tones[0]
    layers[index].style.setProperty(`--h${i + 1}`, hue)
    layers[index].style.setProperty(`--c${i + 1}`, chroma)
  }
}

// The colour of small things: the time line, the active page, the ring of the focus.
const showGlow = (tones) => {
  if (String(tones) === String(glow)) return
  glow = tones
  const [hue, chroma] = tones[0]
  document.documentElement.style.setProperty('--song-h', hue)
  document.documentElement.style.setProperty('--song-c', chroma)
}

/** The ref of <Light />. */
export const mountLight = (element) => {
  layers = element ? [...element.children] : null
  painted = []
  if (!layers) return
  on = 0
  paint(0, shown)
  layers[0].classList.add('is-on')
}

/** tones: up to three [hue, chroma]. One layer goes, the other comes, like two lamps on one dimmer. */
export const showLight = (tones) => {
  showGlow(tones)
  if (!layers) {
    shown = tones
    return
  }
  const isMixed = Boolean(layers[0].style.opacity)
  if (!isMixed && String(tones) === String(shown)) return
  shown = tones

  // The new light comes in the layer that is seen less.
  if (isMixed) on = Number(layers[0].style.opacity) > Number(layers[1].style.opacity) ? 0 : 1
  layers.forEach((layer) => { Object.assign(layer.style, { opacity: '', transition: '' }) })
  layers[on].classList.remove('is-on')
  on = 1 - on
  paint(on, tones)
  layers[on].classList.add('is-on')
}

/**
 * The light while a finger pulls from song to song. all: the tones of every song.
 * place: 2.3 is between the third and the fourth. Only the opacity changes with every frame.
 */
export const mixLight = (all, place) => {
  const first = Math.floor(place)
  const part = place - first
  const from = all[first]
  const to = all[first + 1] || from
  if (!from) return
  shown = part < 0.5 ? from : to
  showGlow(shown)
  if (!layers) return

  const low = first % 2
  paint(low, from)
  paint(1 - low, to)
  Object.assign(layers[low].style, { transition: 'none', opacity: 1 - part ** 2 })
  Object.assign(layers[1 - low].style, { transition: 'none', opacity: 1 - (1 - part) ** 2 })
}
