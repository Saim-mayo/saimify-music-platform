import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SongRow } from '@/components/song'
import { Avatar, Icon, Sheet } from '@/components/ui'
import { getArtistName, getTrackId } from '@/domain/media'
import useProfileData from '@/features/profile/useProfileData'
import { useAuthStore, useThemeStore } from '@/store'
import { canSeeAdmin, isAdmin, isArtistApproved } from '@/utils/authValidation'
import { getPlanName } from '@/utils/planText'
import { getRenewal } from '@/utils/renewal'
import { dispatchErrorToast, showToast } from '@/utils/toast'

const SHOWN = 5
const LONG_NAME = 20
const FROM = { label: 'Recently played', type: 'history' }
const PICTURES = 'image/jpeg,image/png,image/webp' // what the server takes
const WAITING = ['pending', 'pending_review', 'submitted', 'requested']

const roleOf = (user) => {
  if (isAdmin(user)) return 'Admin'
  if (isArtistApproved(user)) return 'Approved artist'
  return user.role === 'artist' ? 'Artist' : 'Listener'
}

const artistStatusOf = ({ artistVerification }) => String(artistVerification?.status || artistVerification?.state || '').toLowerCase()

// "active" says nothing new beside the name of a plan, "past due" does.
const billingText = (plan, subscription) => {
  const status = String(subscription?.status || '')
  const renewal = getRenewal(subscription)
  return [
    plan,
    ['', 'free', 'active'].includes(status) ? '' : status.replaceAll('_', ' '),
    renewal ? `${renewal.label} ${renewal.date}` : '',
  ].filter(Boolean).join(' · ')
}

/** One line of the list. It leads to a page (to), opens a sheet (onOpen), does something (onClick) or only tells. */
function Line({ icon, title, note, to, onOpen, onClick, disabled }) {
  const inside = (
    <>
      <Icon name={icon} size={22} />
      <span><strong>{title}</strong>{note ? <small>{note}</small> : null}</span>
      {to || onOpen ? <Icon name="forward" size={18} /> : null}
    </>
  )
  if (to) return <Link className="menu-item" to={to}>{inside}</Link>
  if (onOpen || onClick) {
    return <button type="button" className="menu-item" onClick={onOpen || onClick} disabled={disabled} aria-haspopup={onOpen ? 'dialog' : undefined}>{inside}</button>
  }
  return <div className="menu-item is-still">{inside}</div>
}

/** A form in a sheet. It shows that it works, says above its button what is wrong, and goes when it is done. */
function SheetForm({ send, done, label, busyLabel = 'Saving…', leave, children }) {
  const form = useRef(null)
  const [isBusy, setIsBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setIsBusy(true)
    setProblem('')
    const found = await send(new FormData(event.currentTarget))
    // Somebody may have closed the sheet meanwhile. Then only a message can say how it went.
    const isOpen = Boolean(form.current)
    if (!found || !isOpen) showToast({ message: found || done, tone: found ? 'error' : 'success' })
    if (!isOpen) return
    if (!found) {
      leave()
      return
    }
    setProblem(found)
    setIsBusy(false)
  }

  return (
    <form className="sheet-form profile-form" ref={form} onSubmit={submit}>
      {children}
      {problem ? <p className="error-text" role="alert">{problem}</p> : null}
      <button type="submit" className="btn btn-primary" disabled={isBusy}>{isBusy ? busyLabel : label}</button>
    </form>
  )
}

export default function Profile() {
  const { user, subscription, plays, loading, error, reload, saveProfile, savePicture, savePassword, askForArtistAccess } = useProfileData()
  const [open, setOpen] = useState('') // '', 'profile', 'password' or 'artist'
  const [picture, setPicture] = useState(null) // { file, url } of the chosen file
  const [isAll, setIsAll] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)
  const theme = useThemeStore((state) => state.theme)
  const toggleTheme = useThemeStore((state) => state.toggleTheme)
  const navigate = useNavigate()
  const fileInput = useRef(null)

  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url) }, [picture])

  const close = () => setOpen('')
  const choosePicture = () => fileInput.current.click()

  const takePicture = ({ target }) => {
    const [file] = target.files
    if (file) setPicture({ file, url: URL.createObjectURL(file) })
    target.value = '' // else the same file cannot be chosen again
  }

  const logout = async () => {
    setIsLeaving(true)
    try {
      await useAuthStore.getState().logout()
    } catch (error) {
      // Logged out here, but the server does not know it: somebody else at this device should.
      dispatchErrorToast(error, 'The server did not answer. Log in and out again to be safe.')
    }
    navigate('/welcome', { replace: true })
  }

  // The session has just ended. The frame leads to the login, this page has nobody to show.
  if (!user) return null

  const name = user.username || 'Your profile'
  const plan = `${getPlanName({ key: (subscription || user.subscription)?.plan })} plan`
  const artistStatus = artistStatusOf(user)
  const isRejected = artistStatus === 'rejected'
  const songs = plays.map(({ song }) => song)

  return (
    <div className="content-shell profile">
      <div>
        <header className="profile-head">
          <button type="button" className="profile-face" onClick={choosePicture} aria-label="Change your picture" title="Change your picture">
            <Avatar user={user} />
            <span><Icon name="edit" size={14} /></span>
          </button>
          <input ref={fileInput} type="file" accept={PICTURES} hidden onChange={takePicture} aria-label="Your picture" />
          <div>
            <h2 data-size={name.length > LONG_NAME ? 'small' : undefined}>{name}</h2>
            <p className="note">{user.isDemo ? 'Demo account' : user.email}</p>
            <p className="note">{roleOf(user)} · {billingText(plan, subscription)}</p>
          </div>
        </header>
        {user.bio ? <p className="profile-bio">{user.bio}</p> : null}

        <div className="menu">
          <Line icon="edit" title="Edit profile" note="Username and bio" onOpen={() => setOpen('profile')} />
          {/* Somebody who signed up with email already has a password. */}
          {user.provider === 'google' ? <Line icon="lock" title="Set a password" note="Log in with your email too" onOpen={() => setOpen('password')} /> : null}
          {canSeeAdmin(user) ? <Line icon="admin" title="Admin" note="Users, songs and payments" to="/admin" /> : null}
          {isAdmin(user) ? null : isArtistApproved(user) ? (
            <Line icon="artist" title="Artist Studio" note="Upload music and manage your releases" to="/artist" />
          ) : WAITING.includes(artistStatus) ? (
            <Line icon="artist" title="Artist access" note="Your request waits for an answer" />
          ) : (
            <Line icon="artist" title="Artist access" note={isRejected ? 'Your last request was declined' : 'Upload your own music'} onOpen={() => setOpen('artist')} />
          )}
          <Line icon={theme === 'dark' ? 'sun' : 'moon'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={toggleTheme} />
          <Line icon="logout" title={isLeaving ? 'Logging out…' : 'Log out'} note={user.isDemo ? 'Ends this demo, nobody can open it again' : undefined} onClick={logout} disabled={isLeaving} />
        </div>
      </div>

      <section className="song-list profile-songs" aria-label="Recently played">
        <div className="profile-songs-head">
          <h2>Recently played</h2>
          {plays.length > SHOWN ? <button type="button" className="chip chip--quiet" onClick={() => setIsAll(!isAll)} aria-expanded={isAll}>{isAll ? 'Show less' : 'Show all'}</button> : null}
        </div>
        {error ? (
          <div className="error-banner">
            <span>{error}</span>
            <button type="button" className="btn btn-ghost btn-compact" onClick={reload}>Retry</button>
          </div>
        ) : null}
        {loading && !plays.length ? (
          <div role="status" aria-label="Loading songs">
            {[1, 2, 3, 4, 5].map((row) => <span className="ghost ghost-row" key={row} />)}
          </div>
        ) : null}
        {plays.length ? (
          <ul>
            {plays.slice(0, isAll ? plays.length : SHOWN).map(({ song, playedAt, when }) => (
              <SongRow key={getTrackId(song)} song={song} songs={songs} from={FROM} note={<><span>{getArtistName(song)}</span>{when ? <time dateTime={playedAt}>{when}</time> : null}</>} />
            ))}
          </ul>
        ) : null}
        {!loading && !error && !plays.length ? (
          <div className="empty">
            <h2>No songs yet</h2>
            <p>What you play shows up here.</p>
            <Link className="btn btn-primary" to="/search">Find a song</Link>
          </div>
        ) : null}
      </section>

      {picture ? (
        <Sheet title="New picture" onClose={() => setPicture(null)}>
          {(leave) => (
            <SheetForm key={picture.url} send={() => savePicture(picture.file)} done="Your new picture is saved." label="Save picture" leave={leave}>
              <img className="profile-preview" src={picture.url} alt="Your new picture" />
              <button type="button" className="btn btn-ghost" onClick={choosePicture}>Choose another</button>
            </SheetForm>
          )}
        </Sheet>
      ) : null}

      {open === 'profile' ? (
        <Sheet title="Edit profile" onClose={close}>
          {(leave) => (
            <SheetForm send={(form) => saveProfile({ username: form.get('username').trim(), bio: form.get('bio').trim() })} done="Profile saved." label="Save" leave={leave}>
              <label className="field">
                <span>Username</span>
                <input className="input" type="text" name="username" defaultValue={user.username} minLength={3} maxLength={20} required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck="false" enterKeyHint="done" />
              </label>
              <label className="field">
                <span>Bio</span>
                <textarea className="input" name="bio" defaultValue={user.bio} maxLength={500} rows={3} placeholder="A few words about you" />
              </label>
            </SheetForm>
          )}
        </Sheet>
      ) : null}

      {open === 'password' ? (
        <Sheet title="Set a password" onClose={close}>
          {(leave) => (
            <SheetForm send={(form) => (form.get('password') === form.get('again') ? savePassword(form.get('password')) : 'Passwords do not match.')} done="Password saved. You can log in with it now." label="Set password" leave={leave}>
              <p className="note">Then you can log in with your email and this password, too.</p>
              {/* A password manager saves the new password under this address. */}
              <input type="email" name="email" autoComplete="username" defaultValue={user.email} readOnly hidden />
              <label className="field">
                <span>Password</span>
                <input className="input" type="password" name="password" required autoComplete="new-password" enterKeyHint="next" />
              </label>
              <label className="field">
                <span>Confirm password</span>
                <input className="input" type="password" name="again" required autoComplete="new-password" enterKeyHint="done" />
              </label>
            </SheetForm>
          )}
        </Sheet>
      ) : null}

      {open === 'artist' ? (
        <Sheet title="Artist access" onClose={close}>
          {(leave) => (
            <SheetForm send={askForArtistAccess} done="Request sent. The answer comes as a notification." label="Send request" busyLabel="Sending…" leave={leave}>
              <p>{isRejected ? 'Your last request was declined. You can send a new one.' : 'Artists upload their own songs and albums. An admin reads every request first.'}</p>
            </SheetForm>
          )}
        </Sheet>
      ) : null}
    </div>
  )
}
