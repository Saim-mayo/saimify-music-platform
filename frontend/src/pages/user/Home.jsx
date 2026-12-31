import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DemoNotice, OverflowMenu, PlaylistPicker, Skeleton } from '@/components/common'
import { Artwork, Icon } from '@/components/ui'
import { usePlayerStore } from '@/store'
import useHomeData from '@/features/home/useHomeData'
import { showToast } from '@/utils/toast'
import { getArtistName } from '@/domain/media'
import { youtubeMedia } from '@/store/youtubeMedia'
import { groupByGenre } from './homeShelves'

const buildDisplay = (item) => {
  const title = item?.title || item?.name || item?.album?.name || 'Untitled'
  const subtitle = getArtistName(item) !== 'Unknown artist' ? getArtistName(item) : item?.album?.title || 'Unknown artist'
  return {
    id: item?._id || item?.id,
    title,
    subtitle,
    item,
  }
}

export default function Home() {
  const navigate = useNavigate()
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayerStore()
  const enqueueTrack = usePlayerStore((state) => state.enqueueTrack)
  const { history, albums, trending, popular, loading, errors, reload } = useHomeData()
  const [openMenuCardId, setOpenMenuCardId] = useState(null)

  const hasVideoSongs = popular.length > 0
  useEffect(() => {
    if (hasVideoSongs) youtubeMedia.prepare()
  }, [hasVideoSongs])

  // Close menu when clicking outside of cards (important for touch devices)
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (openMenuCardId && !event.target.closest('.home-media-card')) {
        setOpenMenuCardId(null)
      }
    }
    if (openMenuCardId) {
      document.addEventListener('click', handleClickOutside)
      return () => document.removeEventListener('click', handleClickOutside)
    }
    return () => {}
  }, [openMenuCardId])

  const featured = popular[0]
  const panels = useMemo(() => groupByGenre(popular), [popular])

  const isTrackActive = (item) => {
    const songId = item?._id || item?.id
    return songId && currentTrack?._id === songId
  }

  const isTrackActivePlaying = (item) => isTrackActive(item) && isPlaying

  const handlePlay = (item, songs) => {
    const songId = item?._id || item?.id
    if (!songId) return

    if (isTrackActivePlaying(item)) {
      togglePlay()
      return
    }

    playTrack(item, songs, songs.indexOf(item))
  }

  const handleQueue = async (item) => {
    const songId = item?._id || item?.id
    if (!songId) return

    try {
      await enqueueTrack(songId)
      showToast({ message: 'Added to queue.', tone: 'success' })
    } catch (error) {
      const message = error?.response?.data?.message || 'Unable to add to queue.'
      showToast({ message, tone: 'error' })
    }
  }

  const handleOpenAlbum = (album) => {
    const albumId = album?._id || album?.id || album?.albumId
    if (!albumId) return
    navigate(`/albums/${encodeURIComponent(albumId)}`)
  }

  const handleCardClick = (cardId, event) => {
    if (event?.target?.closest('.overflow-menu-shell, .overflow-menu-button, .overflow-menu-panel, .overflow-menu-option')) {
      return
    }
    setOpenMenuCardId((current) => (current === cardId ? null : cardId))
  }

  const renderTrackCard = (track, list) => {
    const display = buildDisplay(track)
    const cardId = display.id || `${display.title}-${display.subtitle}`
    const trackId = track?._id || track?.id
    return (
      <div
        className={`home-media-card${openMenuCardId === cardId ? ' menu-open' : ''}${isTrackActive(track) ? ' is-playing' : ''}`}
        key={cardId}
        onClick={(event) => handleCardClick(cardId, event)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpenMenuCardId(null)
        }}
      >
        <button type="button" className="home-media-card-main" onClick={(e) => {
          e.stopPropagation()
          handlePlay(track, list)
        }}>
          <Artwork item={track} size="large" className="home-media-art" />
          <span className="media-card-action playlist-card-action" aria-hidden="true">
            {isTrackActivePlaying(track) ? '⏸' : '▶'}
          </span>
          <div className="home-media-copy">
            <strong>{display.title}</strong>
            <span>{display.subtitle}</span>
          </div>
        </button>
        <div className="home-media-card-menu-wrap">
          <OverflowMenu onOpenChange={(currentOpen) => setOpenMenuCardId((current) => currentOpen ? cardId : current === cardId ? null : current)}>
            <button type="button" className="overflow-menu-option" onClick={() => handleQueue(track)}>Add to queue</button>
            <PlaylistPicker
              songId={trackId}
              buttonLabel="Add to playlist"
              buttonClassName="overflow-menu-option overflow-menu-picker"
              disabled={!trackId}
              onSuccess={() => showToast({ message: 'Added to playlist.', tone: 'success' })}
              onError={(message) => showToast({ message: message || 'Unable to add this song to the playlist.', tone: 'error' })}
            />
          </OverflowMenu>
        </div>
      </div>
    )
  }

  // A song of a coloured panel. Nothing lies on the picture: YouTube asks for that.
  const renderSongTile = (track, list) => {
    const display = buildDisplay(track)
    return (
      <div className={`song-tile${isTrackActive(track) ? ' is-playing' : ''}`} key={display.id}>
        <button type="button" className="song-tile-play" title={display.title} onClick={() => handlePlay(track, list)}>
          <Artwork item={track} className="song-cover" />
          <strong>{display.title}</strong>
        </button>
        <div className="song-tile-foot">
          <span>{display.subtitle}</span>
          <OverflowMenu label={`More for ${display.title}`}>
            <button type="button" className="overflow-menu-option" onClick={() => handleQueue(track)}>Add to queue</button>
            <PlaylistPicker
              songId={display.id}
              buttonLabel="Add to playlist"
              buttonClassName="overflow-menu-option overflow-menu-picker"
              disabled={!display.id}
              onSuccess={() => showToast({ message: 'Added to playlist.', tone: 'success' })}
              onError={(message) => showToast({ message: message || 'Unable to add this song to the playlist.', tone: 'error' })}
            />
          </OverflowMenu>
        </div>
      </div>
    )
  }

  return (
    <div className="content-shell home-shell">
      <h1 className="visually-hidden">Home</h1>

      {featured ? (
        <section className="home-featured" aria-label="Featured song">
          <button type="button" className="home-featured-play" onClick={() => handlePlay(featured, popular)}>
            <Artwork item={featured} className="song-cover" />
            <span className="home-featured-copy">
              <strong>{buildDisplay(featured).title}</strong>
              <span>{buildDisplay(featured).subtitle}, from YouTube</span>
            </span>
            <span className="home-featured-button">
              <Icon name={isTrackActivePlaying(featured) ? 'pause' : 'play'} size={22} />
            </span>
          </button>
        </section>
      ) : loading.trending ? (
        // the popular songs come in the same request round as the trending ones
        <Skeleton className="home-featured home-featured--loading" lines={3} />
      ) : null}

      {panels.map((panel) => (
        <section className={`genre-panel genre-panel--${panel.tone}`} key={panel.name}>
          <div className="genre-panel-head">
            <h2>{panel.name}</h2>
            <button type="button" className="genre-panel-all" aria-label={`Play all of ${panel.name}`} onClick={() => playTrack(panel.songs[0], panel.songs, 0)}>
              <Icon name="play" size={18} />
            </button>
          </div>
          <div className="genre-panel-row">
            {panel.songs.map((track) => renderSongTile(track, panel.songs))}
          </div>
        </section>
      ))}

      <section className="home-section">
        <div className="section-heading">
          <h2>Recently played</h2>
          <span className="section-link">Replay</span>
        </div>
        {loading.history ? (
          <div className="home-card-row">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="home-media-card home-media-card--skeleton">
                <Skeleton className="home-skeleton-card" lines={3} />
              </div>
            ))}
          </div>
        ) : errors.history ? (
          <div className="error-banner">
            <span>{errors.history}</span>
            <button type="button" className="btn btn-ghost btn-compact" onClick={reload}>Retry</button>
          </div>
        ) : !history.length ? (
          <div className="home-empty-state">
            <p>Play something to see it here</p>
          </div>
        ) : (
          <div className="home-card-row">
            {history.slice(0, 6).map((item) => {
              const display = buildDisplay(item)
              const cardId = display.id || `${item?.title}-${item?.artist}`
              return (
                <div
                  className={`home-media-card${openMenuCardId === cardId ? ' menu-open' : ''}${isTrackActive(item) ? ' is-playing' : ''}`}
                  key={cardId}
                  onClick={(event) => handleCardClick(cardId, event)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setOpenMenuCardId(null)
                  }}
                >
                  <button type="button" className="home-media-card-main" onClick={(e) => {
                    e.stopPropagation()
                    handlePlay(item, history)
                  }}>
                    <Artwork item={item} size="large" className="home-media-art" />
                    <span className="playlist-card-action" aria-hidden="true">
                      {isTrackActivePlaying(item) ? '⏸' : '▶'}
                    </span>
                    <div className="home-media-copy">
                      <strong title={display.title}>{display.title}</strong>
                      <span>{display.subtitle}</span>
                    </div>
                  </button>
                  <div className="home-media-card-menu-wrap">
                    <OverflowMenu onOpenChange={(open) => setOpenMenuCardId((current) => open ? cardId : current === cardId ? null : current)}>
                      <button type="button" className="overflow-menu-option" onClick={() => handleQueue(item)}>Add to queue</button>
                      <PlaylistPicker
                        songId={item?._id || item?.id}
                        buttonLabel="Add to playlist"
                        buttonClassName="overflow-menu-option overflow-menu-picker"
                        disabled={!item?._id && !item?.id}
                        onSuccess={() => showToast({ message: 'Added to playlist.', tone: 'success' })}
                        onError={(message) => showToast({ message: message || 'Unable to add this song to the playlist.', tone: 'error' })}
                      />
                    </OverflowMenu>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="home-section">
        <div className="section-heading">
          <h2>Made for you</h2>
          <span className="section-link">Fresh picks</span>
        </div>
        {loading.albums ? (
          <div className="home-card-row">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="home-media-card home-media-card--skeleton">
                <Skeleton className="home-skeleton-card" lines={3} />
              </div>
            ))}
          </div>
        ) : errors.albums ? (
          <div className="error-banner">
            <span>{errors.albums}</span>
            <button type="button" className="btn btn-ghost btn-compact" onClick={reload}>Retry</button>
          </div>
        ) : !albums.length ? (
          <div className="home-empty-state">
            <p>No albums available yet.</p>
          </div>
        ) : (
          <div className="home-card-row">
            {albums.slice(0, 6).map((album) => {
              const display = buildDisplay(album)
              const cardId = display.id || `${display.title}-${display.subtitle}`
              return (
                <div
                  className={`home-media-card${openMenuCardId === cardId ? ' menu-open' : ''}${isTrackActive(album) ? ' is-playing' : ''}`}
                  key={cardId}
                  onClick={(event) => handleCardClick(cardId, event)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setOpenMenuCardId(null)
                  }}
                >
                  <button type="button" className="home-media-card-main" onClick={(e) => {
                    e.stopPropagation()
                    handleOpenAlbum(album)
                  }}>
                    <Artwork item={album} size="large" className="home-media-art" />
                    <span className="playlist-card-action" aria-hidden="true">▶</span>
                    <div className="home-media-copy">
                      <strong>{display.title}</strong>
                      <span>{display.subtitle}</span>
                    </div>
                  </button>
                  <div className="home-media-card-menu-wrap">
                    <OverflowMenu onOpenChange={(open) => setOpenMenuCardId((current) => open ? cardId : current === cardId ? null : current)}>
                      <button type="button" className="overflow-menu-option" onClick={() => handleOpenAlbum(album)}>Open</button>
                    </OverflowMenu>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="home-section">
        <div className="section-heading">
          <h2>Trending tracks</h2>
          <span className="section-link">Popular</span>
        </div>
        {loading.trending ? (
          <div className="home-card-row">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="home-media-card home-media-card--skeleton">
                <Skeleton className="home-skeleton-card" lines={3} />
              </div>
            ))}
          </div>
        ) : errors.trending ? (
          <div className="error-banner">
            <span>{errors.trending}</span>
            <button type="button" className="btn btn-ghost btn-compact" onClick={reload}>Retry</button>
          </div>
        ) : !trending.length ? (
          <div className="home-empty-state">
            <p>No trending tracks available right now.</p>
          </div>
        ) : (
          <div className="home-card-row">
            {trending.slice(0, 6).map((track) => renderTrackCard(track, trending))}
          </div>
        )}
      </section>

      <DemoNotice />
    </div>
  )
}
