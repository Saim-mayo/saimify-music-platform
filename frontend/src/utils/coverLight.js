// The colours of a cover, read in the browser. The picture itself is not changed.
// YouTube and ImageKit allow it (Access-Control-Allow-Origin: *).
const WIDTH = 96
const HEIGHT = 54

const linear = (value) => (value > 0.04045 ? ((value + 0.055) / 1.055) ** 2.4 : value / 12.92)

const toHue = (x, y) => ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360

// Bytes to OKLCH: there "the same colour, darker" stays the same colour.
const toOklch = (red, green, blue) => {
  const r = linear(red / 255)
  const g = linear(green / 255)
  const b = linear(blue / 255)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(x, y), toHue(x, y)]
}

/**
 * pixels: RGBA bytes. Returns up to three tones [hue, chroma], the strongest first.
 * Skin counts little: there is a face on most covers, and without this rule nearly all are orange.
 */
export const tonesOf = (pixels) => {
  const groups = new Map()

  for (let i = 0; i < pixels.length; i += 4) {
    const [lightness, chroma, hue] = toOklch(pixels[i], pixels[i + 1], pixels[i + 2])
    if (chroma < 0.035 || lightness <= 0.15 || lightness >= 0.95) continue

    const isSkin = hue >= 25 && hue <= 80 && chroma < 0.13
    const weight = chroma * (isSkin ? 0.18 : 1)
    const angle = (hue * Math.PI) / 180
    const key = Math.floor(hue / 20)
    const group = groups.get(key) || { weight: 0, x: 0, y: 0, chroma: 0 }
    group.weight += weight
    group.x += weight * Math.cos(angle)
    group.y += weight * Math.sin(angle)
    group.chroma += weight * chroma
    groups.set(key, group)
  }

  const strongest = [...groups.values()].sort((a, b) => b.weight - a.weight).slice(0, 3)
  const tones = strongest.map((group) => [
    Math.round(toHue(group.x, group.y)),
    Number(Math.min(group.chroma / group.weight, 0.2).toFixed(3)),
  ])

  // A black and white cover: a quiet light instead of a wrong colour.
  if (!strongest.length || strongest[0].weight <= 12) return [[tones[0]?.[0] ?? 80, 0.02]]
  return tones
}

// The lamp of an empty room, and what a song gets when its cover cannot be read.
const LAMP = 62
const GENRE_HUES = { Pakistani: 165, Punjabi: 345, Bollywood: 30, Sufi: 300, Pop: 15, Indie: 70, Lofi: 210 }

export const tonesOfGenre = (genre) => [[GENRE_HUES[genre] ?? LAMP, 0.14]]

const readImage = (url) => new Promise((resolve) => {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.onerror = () => resolve(null)
  image.onload = () => {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = WIDTH
      canvas.height = HEIGHT
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(image, 0, 0, WIDTH, HEIGHT)
      resolve(tonesOf(context.getImageData(0, 0, WIDTH, HEIGHT).data))
    } catch {
      resolve(null) // this server does not allow reading
    }
  }
  image.src = url
})

const known = new Map()

/** The tones of a cover, or null when it cannot be read. Never rejects. */
export const readCover = (url) => {
  if (!url) return Promise.resolve(null)
  if (!known.has(url)) known.set(url, readImage(url))
  return known.get(url)
}
