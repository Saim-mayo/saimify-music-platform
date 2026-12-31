import { dayOf } from '@/utils/demoDays'
import { onUserChange, useAuthStore } from './authStore'

const KEY = 'saimify-demo' // { id, day }: the demo account of this browser, and the day of its last reminder

const read = () => {
  try {
    return JSON.parse(window.localStorage.getItem(KEY)) || {}
  } catch {
    return {}
  }
}

// Kept here too: in a browser that stores nothing the reminder comes once, not at every look at the page.
let kept = {}

const keep = (memory) => {
  kept = memory
  try {
    window.localStorage.setItem(KEY, JSON.stringify(memory))
  } catch { /* see above */ }
}

const recall = () => ({ ...kept, ...read() })

/** This browser has a demo that somebody started before, and nobody has logged out of it. */
export const hasDemo = () => Boolean(recall().id)

/** Once on every day after the first one. */
export const isReminderDue = (user, today = dayOf(Date.now())) => (
  Boolean(user?.isDemo) && dayOf(user.createdAt) !== today && recall().day !== today
)

export const noteReminder = (today = dayOf(Date.now())) => keep({ ...recall(), day: today })

onUserChange(() => {
  const { user } = useAuthStore.getState()
  if (!user?.isDemo) keep({})
  else if (recall().id !== user._id) keep({ id: user._id })
})
