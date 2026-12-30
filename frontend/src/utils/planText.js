/** 'pro' -> 'Pro': the names come from Stripe, as somebody typed them there. */
export const getPlanName = (plan) => {
  const name = String(plan?.name || plan?.key || 'Free').trim()
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** The features of a plan as short sentences. null means "no limit". */
export const getPlanFeatures = ({ features } = {}) => {
  if (!features) return []

  const { dailyPlayLimit, canDownload, maxDownloads, adFree } = features
  const downloads = maxDownloads === null ? 'Unlimited downloads' : `${maxDownloads} downloads`

  return [
    dailyPlayLimit === null || dailyPlayLimit === undefined ? 'Unlimited songs' : `${dailyPlayLimit} songs a day`,
    canDownload && maxDownloads !== 0 ? downloads : 'No downloads',
    adFree ? 'No ads' : null,
  ].filter(Boolean)
}
