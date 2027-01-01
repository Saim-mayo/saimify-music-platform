import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// jsdom knows <dialog>, but not how to open it. This is what a browser does, as far as our sheets
// need it: the focus goes into the dialog, and close() brings it back. A dialog that is only taken
// out of the page does not bring it back (checked in Chrome).
const FOCUSABLE = 'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex]'
const cameFrom = new WeakMap()

HTMLDialogElement.prototype.showModal ??= function showModal() {
  if (this.open) return
  cameFrom.set(this, document.activeElement)
  this.open = true
  this.querySelector(FOCUSABLE)?.focus()
}

// jsdom does not have it. Like a browser it wants an element: null as the target ends the whole app.
globalThis.IntersectionObserver ??= class {
  observe(target) {
    if (!(target instanceof Element)) throw new TypeError("parameter 1 is not of type 'Element'.")
  }
  unobserve() {}
  disconnect() {}
}

// Nothing has a place in jsdom, so nothing can scroll.
Element.prototype.scrollIntoView ??= () => {}

HTMLDialogElement.prototype.close ??= function close() {
  if (!this.open) return
  this.open = false
  cameFrom.get(this)?.focus()
  setTimeout(() => this.dispatchEvent(new Event('close')))
}

afterEach(cleanup)
