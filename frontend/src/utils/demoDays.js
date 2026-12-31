const DAY_MS = 24 * 60 * 60 * 1000

const midnight = (time) => new Date(time).setHours(0, 0, 0, 0)

/** The day as a text without a clock, in the time zone of the visitor: "2026-12-31". */
export const dayOf = (time) => {
  const date = new Date(time)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

/**
 * How many nights a demo account still has. 0 is the last day. null: the server did not say when it ends.
 * Rounded, because the day when the clock is changed has 23 or 25 hours.
 */
export const daysLeft = (endsAt, now = Date.now()) => {
  const end = new Date(endsAt ?? NaN).getTime()
  if (Number.isNaN(end)) return null
  return Math.max(0, Math.round((midnight(end) - midnight(now)) / DAY_MS))
}

/** For the end of a sentence: "today", "tomorrow", "in 5 days". */
export const sayWhen = (days) => {
  if (days === null) return 'after 7 days'
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`
}
