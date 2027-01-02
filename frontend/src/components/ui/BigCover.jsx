import { useEffect, useRef, useState } from 'react'
import { getCoverUrl } from '@/domain/media'
import Artwork from './Artwork'

// YouTube has two covers without black bars: 320 px wide (the normal one, about 14 kB) and 1280 px (about 80 kB).
const NORMAL_WIDTH = 320

const getBigUrl = (item) => (item?.source === 'youtube' && item.youtubeId ? `https://i.ytimg.com/vi_webp/${item.youtubeId}/hq720.webp` : '')

// For a size it does not have, YouTube sends a small grey picture, and a browser counts that as loaded.
// Only the width tells the truth.
const isBig = async (url) => {
  const picture = new Image()
  picture.src = url
  await picture.decode()
  return picture.naturalWidth > NORMAL_WIDTH
}

/**
 * The cover of a song in a big place. The normal one is there at once. The sharp one is fetched when
 * the place is seen, and takes over when it is complete.
 * `src` never changes: the cover that flies into the player is found by it (utils/motion.js).
 */
export default function BigCover({ item, alt = '', className = '' }) {
  const image = useRef(null)
  const [arrivedUrl, setArrivedUrl] = useState('')
  const [brokenUrl, setBrokenUrl] = useState('')
  const url = getCoverUrl(item)
  const isShown = Boolean(url) && brokenUrl !== url
  const bigUrl = isShown ? getBigUrl(item) : '' // without the normal picture there is nothing to watch

  useEffect(() => {
    if (!bigUrl || !window.IntersectionObserver || navigator.connection?.saveData) return undefined
    let isOld = false
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      isBig(bigUrl).then((isGood) => { if (isGood && !isOld) setArrivedUrl(bigUrl) }, () => {}) // no network: the normal one stays
    })
    observer.observe(image.current)
    return () => {
      isOld = true
      observer.disconnect()
    }
  }, [bigUrl])

  if (!isShown) return <Artwork item={item} size="large" className={className} />

  const isSharp = Boolean(bigUrl) && arrivedUrl === bigUrl
  // sync: the browser draws the new picture in one step, else there is an empty moment between the two.
  return <img ref={image} className={className} src={url} srcSet={isSharp ? bigUrl : undefined} alt={alt} decoding={isSharp ? 'sync' : 'async'} onError={() => setBrokenUrl(url)} />
}
