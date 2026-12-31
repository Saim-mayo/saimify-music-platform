import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuthStore, useSubscriptionStore } from '@/store'
import { Icon } from '@/components/ui'
import { formatMoney } from '@/utils/money'
import { getPlanFeatures, getPlanName } from '@/utils/planText'
import { getRenewal } from '@/utils/renewal'

const INTERVALS = ['monthly', 'yearly']

const BillingPage = () => {
  const [searchParams] = useSearchParams()
  const isDemo = useAuthStore((state) => Boolean(state.user?.isDemo))
  // Subscription store (zustand)
  const store = useSubscriptionStore()
  const {
    plans = [],
    subscription = null,
    history = [],
    features = null,
    loading: storeLoading = false,
    error: storeError = '',
    loadPlans,
    loadSubscriptionStatus,
    loadHistory,
    checkout,
    changePlan,
    openPortal,
    cancelCurrentSubscription,
    resumeCurrentSubscription,
  } = store

  // Local UI state
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [pendingChange, setPendingChange] = useState(null)
  const [pendingCheckout, setPendingCheckout] = useState(null)
  const [pendingCancel, setPendingCancel] = useState(false)
  const [selectedIntervals, setSelectedIntervals] = useState({})
  // Until the server has said it, nobody knows the plan. "Free" would be wrong for somebody who pays.
  const [planAnswer, setPlanAnswer] = useState(subscription ? 'here' : 'coming') // or 'failed'
  const isPlanKnown = planAnswer === 'here'
  const [isHistoryKnown, setIsHistoryKnown] = useState(false)

  // Derived values
  const currentPlanKey = subscription?.planKey || subscription?.plan || 'free'
  const currentInterval = subscription?.billingInterval || 'monthly'
  const hasActiveStripeSubscription = Boolean(subscription && subscription?.stripeSubscriptionId)
  const isEntitledSubscription = Boolean(subscription && subscription?.status === 'active')
  const currentPlanName = getPlanName(plans.find((item) => item.key === currentPlanKey) || { key: currentPlanKey })
  const renewal = getRenewal(subscription)

  useEffect(() => {
    let mounted = true
    const init = async () => {
      setError('')
      const loadPlanOfUser = async () => {
        try {
          await loadSubscriptionStatus?.()
          if (mounted) setPlanAnswer('here')
        } catch (problem) {
          if (mounted) setPlanAnswer((before) => (before === 'here' ? before : 'failed'))
          throw problem
        }
      }
      const loadPayments = async () => {
        await loadHistory?.()
        if (mounted) setIsHistoryKnown(true)
      }
      try {
        await Promise.all([loadPlans?.(), loadPlanOfUser(), loadPayments()])

        if (searchParams.get('checkout') === 'success') {
          setMessage('Payment received. Syncing your subscription…')

          for (let attempt = 0; attempt < 5; attempt += 1) {
            const result = await loadSubscriptionStatus?.()
            const status = result?.subscriptionData?.subscription?.status
            if (status === 'active' || status === 'trialing') break
            await new Promise((resolve) => window.setTimeout(resolve, 1000))
          }

          await loadHistory?.()
          window.history.replaceState({}, '', window.location.pathname)
          setMessage('Payment received. Your subscription is now active.')
        }
      } catch (err) {
        if (!mounted) return
        setError(err?.response?.data?.message || 'Unable to load billing data.')
      }
    }
    init()
    return () => { mounted = false }
  }, [loadPlans, loadSubscriptionStatus, loadHistory, searchParams])

  /* Helpers */
  const formatAmount = (amount, currency) => (amount === null || amount === undefined ? 'Included' : formatMoney(amount, currency))

  const formatHistoryDate = (value) => {
    if (!value) return ''
    const d = typeof value === 'number' || !isNaN(Number(value)) ? new Date(value) : new Date(value)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  }

  const getHistoryStatusLabel = (entry) => {
    const status = String(entry?.status || 'paid').toLowerCase()
    if (status === 'failed') return 'Failed'
    if (status === 'pending') return 'Pending'
    return 'Paid'
  }

  const getHistoryStatusClass = (entry) => {
    const status = String(entry?.status || 'paid').toLowerCase()
    if (status === 'failed') return 'billing-history-status billing-history-status--failed'
    if (status === 'pending') return 'billing-history-status billing-history-status--pending'
    return 'billing-history-status billing-history-status--paid'
  }

  const formatHistoryAmount = (entry) => {
    if (entry.amount === null || entry.amount === undefined) return 'Included'
    const formatted = formatAmount(entry.amount, entry.currency)
    if (entry.amount === 0 && entry.billingReason === 'subscription_update') {
      return `${formatted} (prorated — plan change had no remaining time to bill)`
    }
    if (entry.billingReason === 'subscription_update') {
      return `${formatted} (prorated adjustment)`
    }
    return formatted
  }

  const getPriceByInterval = (plan, interval) => {
    const prices = Array.isArray(plan?.prices) ? plan.prices : []
    return prices.find((price) => price?.interval === interval) || null
  }

  const getPlanKey = (plan) => plan?.key || plan?.id || (plan?.name || '').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') || 'plan'

  const getPlanStatus = (plan, interval) => {
    const planKey = getPlanKey(plan)
    const isFreePlan = planKey === 'free' || plan.level === 0

    if (isFreePlan && currentPlanKey === 'free') return 'current'
    if (isFreePlan && hasActiveStripeSubscription) return 'no-action'
    if (!hasActiveStripeSubscription || !isEntitledSubscription) return 'checkout'
    if (!isEntitledSubscription && currentPlanKey !== 'free') return 'change'
    const isCurrentSelection = currentPlanKey === plan.key && currentInterval === interval
    if (isCurrentSelection) return 'current'
    return 'change'
  }

  const getPlanChangeDirection = (plan, interval) => {
    const currentPlan = plans.find((item) => item.key === currentPlanKey)
    const selectedPrice = getPriceByInterval(plan, interval)
    const currentPrice = getPriceByInterval(currentPlan, currentInterval)

    if (selectedPrice && currentPrice && typeof selectedPrice.amount === 'number' && typeof currentPrice.amount === 'number') {
      if (selectedPrice.amount > currentPrice.amount) return 'upgrade'
      if (selectedPrice.amount < currentPrice.amount) return 'downgrade'
    }

    return plan.level > (currentPlan?.level || 0) ? 'upgrade' : 'downgrade'
  }

  const getActionLabel = (plan, interval, previewDirection) => {
    const planStatus = getPlanStatus(plan, interval)
    if (planStatus === 'current') return 'Current plan'
    if (planStatus === 'change') {
      if (previewDirection === 'upgrade' || previewDirection === 'downgrade') return previewDirection === 'upgrade' ? 'Upgrade' : 'Downgrade'
      return getPlanChangeDirection(plan, interval) === 'upgrade' ? 'Upgrade' : 'Downgrade'
    }
    return 'Choose plan'
  }

  const formatPricingSummary = (data) => {
    if (!data?.pricingSummary) return data?.message || 'Plan change request submitted.'
    const { effect, deltaAmount, currency } = data.pricingSummary
    const amountLabel = formatAmount(deltaAmount, currency)
    if (effect === 'charge') return `${data.message || 'Plan change request submitted.'} Estimated charge: ${amountLabel}.`
    if (effect === 'credit') return `${data.message || 'Plan change request submitted.'} Estimated credit: ${amountLabel}.`
    return data.message || 'Plan change request submitted.'
  }

  const handleIntervalToggle = (planKey, interval) => {
    setSelectedIntervals((previous) => ({ ...previous, [planKey]: interval }))
  }

  /* Handlers that call store actions */
  const handleCheckout = async (plan, interval) => {
    setMessage('')
    setPendingChange(null)
    setPendingCheckout({ plan, interval })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const confirmPendingCheckout = async () => {
    if (!pendingCheckout) return
    setSubmitting(true)
    setMessage('')
    try {
      const data = await checkout?.({ planKey: pendingCheckout.plan.key, interval: pendingCheckout.interval })
      if (data?.url) {
        window.location.assign(data.url)
        return
      }
      setPendingCheckout(null)
      setMessage(data?.message || 'Checkout started successfully.')
    } catch (error) {
      const message = error?.response?.data?.message || 'Unable to start checkout.'
      if (message && message.toLowerCase().includes('change-plan')) {
        setPendingCheckout(null)
        setPendingChange({
          plan: pendingCheckout.plan,
          interval: pendingCheckout.interval,
          direction: getPlanChangeDirection(pendingCheckout.plan, pendingCheckout.interval),
          summary: message,
        })
        setMessage('You already have an active subscription. Review the plan change action below.')
        return
      }
      setMessage(message)
    } finally {
      setSubmitting(false)
    }
  }

  const handlePlanChange = async (plan, interval) => {
    setMessage('')
    setSubmitting(true)
    try {
      const data = await changePlan?.({ planKey: plan.key, interval })
      setPendingChange({
        plan,
        interval,
        direction: data?.direction || getPlanChangeDirection(plan, interval),
        summary: formatPricingSummary(data),
      })
      setMessage('Review the estimated adjustment before finalizing the switch.')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (error) {
      setMessage(error?.response?.data?.message || 'Unable to change your plan right now.')
    } finally {
      setSubmitting(false)
    }
  }

  const confirmPendingChange = async () => {
    if (!pendingChange) return
    setSubmitting(true)
    setMessage('')
    try {
      try {
        await changePlan?.({ planKey: pendingChange.plan.key, interval: pendingChange.interval })
      } catch (error) {
        if (error?.response?.status !== 409) throw error
      }
      await loadSubscriptionStatus?.()
      await loadPlans?.()
      await loadHistory?.()
      setPendingChange(null)
      setMessage(`Plan update processed for ${getPlanName(pendingChange.plan)}.`)
    } catch (error) {
      setMessage(error?.response?.data?.message || 'We could not confirm the plan change right now.')
    } finally {
      setSubmitting(false)
    }
  }

  const handlePortal = async () => {
    setMessage('')
    try {
      const data = await openPortal?.()
      if (data?.url) {
        window.location.assign(data.url)
        return
      }
      setMessage('Billing portal opened.')
    } catch (error) {
      setMessage(error?.response?.data?.message || 'Unable to open the billing portal right now.')
    }
  }

  const handleCancel = () => {
    setMessage('')
    setPendingCancel(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const confirmPendingCancel = async () => {
    setSubmitting(true)
    setMessage('')
    try {
      const data = await cancelCurrentSubscription?.({ atPeriodEnd: false })
      await loadSubscriptionStatus?.()
      await loadHistory?.()
      setPendingCancel(false)
      setMessage(data?.message || 'Subscription cancelled.')
    } catch (error) {
      setMessage(error?.response?.data?.message || 'Unable to cancel this subscription right now.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleResume = async () => {
    setMessage('')
    try {
      const data = await resumeCurrentSubscription?.()
      await loadSubscriptionStatus?.()
      await loadHistory?.()
      setMessage(data?.message || 'Subscription resumed.')
    } catch (error) {
      setMessage(error?.response?.data?.message || 'Unable to resume the subscription right now.')
    }
  }

  return (
    <div className="content-shell billing">
      <p className="demo-notice">
        {isDemo
          ? `Your demo account has ${isPlanKnown ? `the ${currentPlanName} plan` : 'every feature'} for 7 days, without a payment. To try the checkout, create a free account.`
          : 'Payments run in test mode, no real money is taken. Pay with the card number 4242 4242 4242 4242, any future date and any CVC.'}
      </p>
      {message ? <p className="billing-message" role="status">{message}</p> : null}
      {error || storeError ? <div className="error-banner"><span>{error || storeError}</span><button type="button" className="btn btn-ghost btn-compact" onClick={() => window.location.reload()}>Retry</button></div> : null}

      {pendingChange ? (
        <section className="billing-ask">
          <h2>Confirm plan change</h2>
          <p>{pendingChange.summary}</p>
          <button type="button" className="btn btn-primary" onClick={confirmPendingChange} disabled={submitting}>
            {submitting ? 'Working…' : 'Confirm change'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPendingChange(null)} disabled={submitting}>Cancel</button>
        </section>
      ) : null}

      {pendingCheckout ? (
        <section className="billing-ask">
          <h2>Confirm checkout</h2>
          <p>You’re about to start checkout for {getPlanName(pendingCheckout.plan)} ({pendingCheckout.interval}).</p>
          <button type="button" className="btn btn-primary" onClick={confirmPendingCheckout} disabled={submitting}>
            {submitting ? 'Working…' : 'Confirm checkout'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPendingCheckout(null)} disabled={submitting}>Cancel</button>
        </section>
      ) : null}

      {pendingCancel ? (
        <section className="billing-ask">
          <h2>Confirm cancel subscription</h2>
          <p>Do you really want to cancel your subscription? This will stop renewals and may end access to paid features.</p>
          <button type="button" className="btn btn-primary" onClick={confirmPendingCancel} disabled={submitting}>
            {submitting ? 'Working…' : 'Confirm cancel'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPendingCancel(false)} disabled={submitting}>Keep subscription</button>
        </section>
      ) : null}

      {/* While it loads, the same block without its words: so nothing moves when they come. */}
      {planAnswer === 'failed' ? null : (
        <section className={`billing-now${isPlanKnown ? '' : ' ghost'}`} aria-label="Your plan" aria-busy={!isPlanKnown}>
          <div>
            <h2>{currentPlanName}</h2>
            <p className="note">
              <span>Status: <span className={`billing-status${String(subscription?.status || 'none').toLowerCase() === 'active' ? ' is-active' : ''}`}>{subscription?.status || 'No subscription'}</span></span>
              {renewal ? <span>{renewal.label} {renewal.date}</span> : null}
            </p>
          </div>
          <p className="billing-price">
            <strong>{(() => {
              const plan = plans.find((p) => getPlanKey(p) === currentPlanKey)
              const price = plan ? getPriceByInterval(plan, currentInterval) : null
              return price && !isDemo ? formatAmount(price.amount, price.currency) : 'Included'
            })()}</strong>
            <span>{subscription?.billingInterval || 'monthly'}</span>
          </p>
          {features || !isPlanKnown ? (
            <dl className="billing-facts">
              <div><dt>Songs a day</dt><dd>{features?.dailyPlayLimit ?? 'unlimited'}</dd></div>
              <div><dt>Downloads remaining</dt><dd>{features?.downloadsRemaining ?? 'unlimited'}</dd></div>
              <div><dt>Ad-free</dt><dd>{features?.showAds === false ? 'Yes' : 'No'}</dd></div>
            </dl>
          ) : null}
          <div className="billing-keys">
            {hasActiveStripeSubscription ? (
              <button type="button" className="btn btn-ghost btn-compact" onClick={handleCancel} disabled={submitting}>Cancel subscription</button>
            ) : null}
            {subscription?.cancelAtPeriodEnd && hasActiveStripeSubscription ? (
              <button type="button" className="btn btn-ghost btn-compact" onClick={handleResume} disabled={submitting}>Resume subscription</button>
            ) : null}
          </div>
        </section>
      )}

      <section>
        <h2 className="head">Plans</h2>
        {/* Ghosts until the plans are there. After that a line at the top, so nothing on the page moves. */}
        {storeLoading || (!plans.length && !storeError) ? <div className="billing-wait" role="status" aria-label="Loading"><span className="ghost" /><span className="ghost" /><span className="ghost" /><span className="ghost" /></div> : null}
        <div className="plans">
          {plans.map((plan) => {
            const key = getPlanKey(plan)
            const activeInterval = selectedIntervals[key] || 'monthly'
            const selectedPrice = getPriceByInterval(plan, activeInterval)
            const planStatus = getPlanStatus(plan, activeInterval)
            const previewDirection = pendingChange?.plan?.key === key && pendingChange?.interval === activeInterval ? pendingChange.direction : null
            const actionLabel = getActionLabel(plan, activeInterval, previewDirection)
            const isCurrentSelection = isPlanKnown && (isDemo ? key === currentPlanKey : planStatus === 'current')
            const canUseInterval = (interval) => Array.isArray(plan.prices) && plan.prices.some((price) => price?.interval === interval)

            return (
              <article className={`plan${isCurrentSelection ? ' is-current' : ''}`} key={key}>
                <h3>{getPlanName(plan)}</h3>
                <p className="plan-price">
                  <strong>{selectedPrice ? formatAmount(selectedPrice.amount, selectedPrice.currency) : 'Included'}</strong>
                  <span>{selectedPrice ? (selectedPrice.interval === 'yearly' ? 'per year' : 'per month') : 'no payment'}</span>
                </p>
                <ul>
                  {getPlanFeatures(plan).map((feature) => <li key={feature}>{feature}</li>)}
                </ul>
                <div className="plan-foot">
                  {plan.prices?.length ? (
                    <div className="plan-switch" role="group" aria-label="Pay monthly or yearly">
                      {INTERVALS.map((interval) => {
                        const available = canUseInterval(interval)
                        return (
                          <button
                            type="button"
                            key={interval}
                            disabled={!available}
                            onClick={() => handleIntervalToggle(key, interval)}
                            aria-pressed={activeInterval === interval}
                          >
                            {interval === 'monthly' ? 'Monthly' : 'Yearly'}
                          </button>
                        )
                      })}
                    </div>
                  ) : null}
                  {isCurrentSelection ? (
                    <span className="plan-current"><Icon name="check" size={16} />Current</span>
                  ) : isDemo || !isPlanKnown ? null : planStatus === 'no-action' ? (
                    <span className="note">Cancel your subscription to go back to Free.</span>
                  ) : (
                    <button type="button" className="btn btn-primary" onClick={() => (planStatus === 'checkout' ? handleCheckout(plan, activeInterval) : handlePlanChange(plan, activeInterval))} disabled={submitting}>
                      {actionLabel}
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <section>
        <div className="payments-head">
          <h2 className="head">Billing history</h2>
          {isDemo ? null : <button type="button" className="btn btn-ghost btn-compact" onClick={handlePortal}>Open billing portal</button>}
        </div>
        {history.length ? (
          <ul className="payments">
            {history.slice(0, 8).map((entry) => (
              <li key={entry._id || entry.id}>
                <small>{formatHistoryDate(entry.createdAt || entry.updatedAt)}</small>
                <strong>{getPlanName({ name: entry.planName || entry.plan || 'Plan' })}</strong>
                <small className={getHistoryStatusClass(entry)}>{getHistoryStatusLabel(entry)}</small>
                <span>{formatHistoryAmount(entry)}</span>
              </li>
            ))}
          </ul>
        ) : isHistoryKnown ? <p className="note">No payment history yet.</p> : null}
      </section>
    </div>
  )
}

export default BillingPage
