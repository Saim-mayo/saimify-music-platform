/** Stripe counts in the smallest unit: 999 usd is $9.99. */
export const formatMoney = (amount, currency) => {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'usd' }).format(amount / 100)
  } catch {
    return `${amount / 100} ${currency}` // a currency that the browser does not know
  }
}
