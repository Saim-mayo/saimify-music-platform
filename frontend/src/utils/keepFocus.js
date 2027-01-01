const CONTROLS = 'a[href], button, input, select, textarea'
const BOXES = 'dialog, main, .stage, .topbar'
const PLAY_KEY = '.stage .key--play'

const controlsOf = (box) => [...box.querySelectorAll(CONTROLS)]

// A sheet tells by its name which step it shows, a page by its address.
const stepOf = (box) => (box.matches('dialog') ? box.getAttribute('aria-label') : window.location.pathname)

const take = (element) => {
  element.focus()
  return document.activeElement === element
}

// The control in this place, or the nearest one that can have the focus.
const focusAt = (box, place) => {
  const controls = controlsOf(box)
  return [...controls.slice(place), ...controls.slice(0, place).reverse()].some(take)
}

/** The start of the page: the next Tab goes to its first link or button. */
export const focusPage = () => {
  const page = document.querySelector('main')
  if (!page) return
  page.tabIndex = -1 // so that a script can give it the focus, the Tab key does not stop there
  page.focus()
}

/** The key for play and pause. false: the player is not open. */
export const focusPlayer = () => {
  const key = document.querySelector(PLAY_KEY)
  return Boolean(key) && take(key)
}

// Something else stands there now. A sheet goes on with its first line, a page with its start.
const focusStart = (box) => {
  if (!box.matches('dialog')) focusPage()
  else if (!focusAt(box.querySelector('.sheet-body') || box, 0)) focusAt(box, 0)
}

/**
 * For everybody without a finger or a mouse. The button that was pressed often goes away by that: a song
 * leaves the queue, a menu shows its next step, a playlist is deleted. Then the browser drops the focus to
 * the start of the document, and the way back is long. Here it goes to what stands in the same place now.
 * One watcher for the whole app, so no list and no menu has to think of it. Returns a function that stops it.
 *
 * It also shows the whole button that the Tab key has reached. The browser is content when a small part can be
 * seen, and does not know that the player and the bar lie over the page (see scroll-margin in frame.css).
 */
export default function keepFocus() {
  let uses = [] // the last press in the page and in every open sheet, the newest at the end

  const remember = ({ target, detail }) => {
    // 0: it was a key or a screen reader. A finger does not miss the focus, and the page must not move for it.
    const control = detail === 0 ? target.closest?.(CONTROLS) : null
    const box = control?.closest(BOXES)
    if (!box || control.hidden) return // "Add files" presses a hidden field, the focus belongs to the button
    uses = uses.filter((use) => use.box !== box)
    const hadPlayer = Boolean(document.querySelector(PLAY_KEY))
    uses.push({ box, step: stepOf(box), control, place: controlsOf(box).indexOf(control), wasOff: false, hadPlayer })
  }

  const repair = () => {
    uses = uses.filter(({ box }) => box.isConnected)
    const last = uses.at(-1)
    if (!last) return

    // Many buttons are switched off while the server works. They get the focus back after that.
    last.wasOff ||= Boolean(last.control.disabled)
    if (document.activeElement !== document.body) return
    if (last.control.isConnected) {
      if (last.wasOff && take(last.control)) last.wasOff = false
      return
    }

    uses.pop()
    // A big cover is the player now. In its place stands another list, and the next Enter would play something else.
    if (!last.hadPlayer && focusPlayer()) return
    if (stepOf(last.box) !== last.step || !focusAt(last.box, last.place)) focusStart(last.box)
  }

  const show = ({ target }) => {
    if (!target.matches(':is(.content-area, .admin-route) :is(a, button):focus-visible') || target.closest('.search-field')) return
    // These rows snap: the browser moves a cover back that stands somewhere between two places. So it goes to its own.
    const cover = target.closest('.deck-track > *, .shelf-track > *')
    ;(cover || target).scrollIntoView({ block: 'nearest', inline: cover ? 'start' : 'nearest' })
  }

  const watcher = new MutationObserver(repair)
  watcher.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] })
  document.addEventListener('click', remember, true)
  document.addEventListener('focusin', show)
  return () => {
    watcher.disconnect()
    document.removeEventListener('focusin', show)
    document.removeEventListener('click', remember, true)
  }
}
