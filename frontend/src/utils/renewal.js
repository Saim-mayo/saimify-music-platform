/**
 * When the paid plan renews or, after a cancellation, ends.
 * Returns null without a paid plan.
 */
export const getRenewal = (subscription) => {
  if (!subscription?.expiresAt) return null
  const date = new Date(subscription.expiresAt)
  if (Number.isNaN(date.getTime())) return null

  return {
    label: subscription.cancelAtPeriodEnd ? 'Ends' : 'Renews',
    date: date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
  }
}
