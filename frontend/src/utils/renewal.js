/**
 * When the paid plan renews or ends. Without a subscription at Stripe (after a
 * cancellation, or in the demo) nothing renews it.
 * Returns null without a paid plan.
 */
export const getRenewal = (subscription) => {
  if (!subscription?.expiresAt) return null
  const date = new Date(subscription.expiresAt)
  if (Number.isNaN(date.getTime())) return null

  return {
    label: subscription.cancelAtPeriodEnd || !subscription.stripeSubscriptionId ? 'Ends' : 'Renews',
    date: date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }),
  }
}
