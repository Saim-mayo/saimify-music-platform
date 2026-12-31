import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore, useSubscriptionStore } from '@/store'
import BillingPage from './BillingPage'

// The page asks the browser for its way to write money, so the test does the same.
const money = (amount) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'usd' }).format(amount)

const prices = (monthly, yearly) => [
  { interval: 'yearly', amount: yearly, currency: 'usd' },
  { interval: 'monthly', amount: monthly, currency: 'usd' },
]
const plans = [
  { key: 'free', name: 'Free', level: 0, prices: [], features: { dailyPlayLimit: 10, canDownload: false, maxDownloads: 0, adFree: false } },
  { key: 'basic', name: 'Basic', level: 1, prices: prices(499, 4999), features: { dailyPlayLimit: 50, canDownload: false, maxDownloads: 0, adFree: false } },
  { key: 'pro', name: 'pro', level: 2, prices: prices(999, 9999), features: { dailyPlayLimit: null, canDownload: true, maxDownloads: 50, adFree: true } },
  { key: 'max', name: 'max', level: 3, prices: prices(1499, 14999), features: { dailyPlayLimit: null, canDownload: true, maxDownloads: null, adFree: true } },
]
const free = { plan: 'free', status: 'free', billingInterval: null, stripeSubscriptionId: null, expiresAt: null }
const pro = { plan: 'pro', status: 'active', billingInterval: 'monthly', stripeSubscriptionId: 'sub_1', expiresAt: '2027-01-30T12:00:00.000Z', cancelAtPeriodEnd: false }

describe('BillingPage', () => {
  const before = useSubscriptionStore.getState()
  let store

  const show = async ({ user = {}, address = '/billing', ...state } = {}) => {
    store = {
      loadPlans: vi.fn().mockResolvedValue({}),
      loadSubscriptionStatus: vi.fn().mockResolvedValue({ subscriptionData: { subscription: { status: 'active' } } }),
      loadHistory: vi.fn().mockResolvedValue({}),
      checkout: vi.fn().mockResolvedValue({}),
      changePlan: vi.fn().mockResolvedValue({}),
      openPortal: vi.fn().mockResolvedValue({}),
      cancelCurrentSubscription: vi.fn().mockResolvedValue({}),
      resumeCurrentSubscription: vi.fn().mockResolvedValue({}),
    }
    useAuthStore.setState({ user })
    useSubscriptionStore.setState({ plans, subscription: free, history: [], features: null, loading: false, error: '', ...store, ...state })
    render(<MemoryRouter initialEntries={[address]}><BillingPage /></MemoryRouter>)
    await act(async () => {})
  }

  const planOf = (name) => screen.getAllByRole('article').find((article) => within(article).queryByRole('heading', { name }))
  const press = async (name, place = screen) => {
    await act(async () => { fireEvent.click(place.getAllByRole('button', { name })[0]) })
  }

  beforeEach(() => { window.scrollTo = vi.fn() })

  afterEach(() => {
    useSubscriptionStore.setState(before)
    useAuthStore.setState({ user: null })
  })

  it('does not say "Free" before the server has said which plan it is', async () => {
    let answer
    await show({ subscription: null, plans: [], loadSubscriptionStatus: () => new Promise((resolve) => { answer = resolve }), loadHistory: () => new Promise(() => {}) })
    const plan = screen.getByRole('region', { name: 'Your plan' })
    expect(plan).toHaveAttribute('aria-busy', 'true')
    expect(plan).toHaveClass('ghost')
    expect(screen.queryByText('No payment history yet.')).toBeNull()

    await act(async () => {
      useSubscriptionStore.setState({ plans, subscription: pro })
      answer({})
    })

    expect(plan).toHaveAttribute('aria-busy', 'false')
    expect(plan).not.toHaveClass('ghost')
    expect(within(plan).getByRole('heading')).toHaveTextContent('Pro')
  })

  // Somebody who pays would read "Free" and "No payment history yet."
  it('says nothing about the plan and the payments when the server did not say it', async () => {
    const noAnswer = vi.fn().mockRejectedValue(new Error('500'))
    await show({ subscription: null, loadSubscriptionStatus: noAnswer, loadHistory: noAnswer })

    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your plan' })).toBeNull()
    expect(screen.queryByText('No payment history yet.')).toBeNull()
    expect(planOf('Pro')).toHaveTextContent(money(9.99))
    for (const text of ['Current', 'Choose plan', 'Upgrade', 'Downgrade']) expect(screen.queryByText(text)).toBeNull()
  })

  it('waits for the payments without an empty message', async () => {
    await show({ loadHistory: () => new Promise(() => {}) })

    expect(screen.queryByText('No payment history yet.')).toBeNull()
  })

  it('keeps the plan of the last visit when the server does not answer', async () => {
    await show({ subscription: pro, loadSubscriptionStatus: vi.fn().mockRejectedValue(new Error('500')) })

    expect(within(screen.getByRole('region', { name: 'Your plan' })).getByRole('heading')).toHaveTextContent('Pro')
    expect(planOf('Pro')).toHaveTextContent('Current')
  })

  it('shows every plan with its price and what is in it, and that no real money is taken', async () => {
    await show()

    expect(screen.getByText(/Payments run in test mode, no real money is taken.*4242 4242 4242 4242/)).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(4)
    expect(planOf('Free')).toHaveTextContent('Current')
    expect(within(planOf('Free')).queryByRole('button')).toBeNull()
    expect(planOf('Basic')).toHaveTextContent('50 songs a day')
    expect(planOf('Pro')).toHaveTextContent('50 downloads')
    expect(planOf('Max')).toHaveTextContent('Unlimited downloads')
    expect(planOf('Max')).toHaveTextContent(money(14.99))
    expect(planOf('Max')).toHaveTextContent('per month')
  })

  it('changes the price of one plan with its interval', async () => {
    await show()

    await press('Yearly', within(planOf('Pro')))

    expect(planOf('Pro')).toHaveTextContent(money(99.99))
    expect(planOf('Pro')).toHaveTextContent('per year')
    expect(planOf('Max')).toHaveTextContent(money(14.99))
  })

  it('starts a checkout only after the question', async () => {
    await show()

    await press('Yearly', within(planOf('Pro')))
    await press('Choose plan', within(planOf('Pro')))
    expect(screen.getByText('You’re about to start checkout for Pro (yearly).')).toBeInTheDocument()
    expect(store.checkout).not.toHaveBeenCalled()

    await press('Cancel')
    expect(screen.queryByText('Confirm checkout')).toBeNull()

    await press('Choose plan', within(planOf('Basic')))
    await press('Confirm checkout')
    expect(store.checkout).toHaveBeenCalledExactlyOnceWith({ planKey: 'basic', interval: 'monthly' })
    expect(screen.getByText('Checkout started successfully.')).toBeInTheDocument()
  })

  it('asks before it changes a paid plan', async () => {
    await show({ subscription: pro })
    store.changePlan.mockResolvedValue({ message: 'Ready.', direction: 'upgrade', pricingSummary: { effect: 'charge', deltaAmount: 500, currency: 'usd' } })

    expect(planOf('Pro')).toHaveTextContent('Current')
    expect(planOf('Free')).toHaveTextContent('Cancel your subscription to go back to Free.')
    expect(within(planOf('Basic')).getByRole('button', { name: 'Downgrade' })).toBeEnabled()

    await press('Upgrade', within(planOf('Max')))
    expect(store.changePlan).toHaveBeenCalledExactlyOnceWith({ planKey: 'max', interval: 'monthly' })
    expect(screen.getByText(`Ready. Estimated charge: ${money(5)}.`)).toBeInTheDocument()

    await press('Confirm change')
    expect(store.changePlan).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Plan update processed for Max.')).toBeInTheDocument()
  })

  it('shows the paid plan and cancels it only after the question', async () => {
    await show({ subscription: pro, features: { downloadsRemaining: 47, dailyPlayLimit: null, showAds: false } })

    expect(screen.getAllByText('active')[0]).toBeInTheDocument()
    expect(screen.getAllByText(/Renews/)[0].parentElement).toHaveTextContent('2027')
    expect(screen.getByText(/47/)).toBeInTheDocument()
    expect(screen.getByText(/unlimited/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resume subscription' })).toBeNull()

    await press('Cancel subscription')
    expect(store.cancelCurrentSubscription).not.toHaveBeenCalled()
    await press('Keep subscription')
    expect(screen.queryByText('Confirm cancel subscription')).toBeNull()

    await press('Cancel subscription')
    await press('Confirm cancel')
    expect(store.cancelCurrentSubscription).toHaveBeenCalledExactlyOnceWith({ atPeriodEnd: false })
    expect(screen.getByText('Subscription cancelled.')).toBeInTheDocument()
  })

  it('brings back a subscription that ends', async () => {
    await show({ subscription: { ...pro, cancelAtPeriodEnd: true } })

    expect(screen.getAllByText(/Ends/)[0].parentElement).toHaveTextContent('2027')
    await press('Resume subscription')

    expect(store.resumeCurrentSubscription).toHaveBeenCalledOnce()
    expect(screen.getByText('Subscription resumed.')).toBeInTheDocument()
  })

  it('lists the last eight payments and opens the billing portal', async () => {
    const entry = (n, more) => ({ _id: `pay-${n}`, plan: 'pro', amount: 999, currency: 'usd', status: 'paid', createdAt: '2026-12-05T12:00:00.000Z', ...more })
    await show({
      history: [
        entry(1), entry(2, { status: 'failed' }), entry(3, { status: 'pending' }),
        entry(4, { plan: 'max', amount: 310, billingReason: 'subscription_update' }),
        entry(5, { amount: 0, billingReason: 'subscription_update' }),
        entry(6), entry(7), entry(8), entry(9, { plan: 'basic' }),
      ],
    })

    expect(screen.getAllByText('Paid')).toHaveLength(6)
    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.getByText('Pending')).toBeInTheDocument()
    expect(screen.getByText(`${money(3.1)} (prorated adjustment)`)).toBeInTheDocument()
    expect(screen.getByText(/plan change had no remaining time to bill/)).toBeInTheDocument()
    expect(screen.getAllByText(/Dec.*2026|2026.*Dec/)).toHaveLength(8)

    await press('Open billing portal')
    expect(store.openPortal).toHaveBeenCalledOnce()
  })

  it('has nothing to pay in the demo', async () => {
    await show({ user: { isDemo: true }, subscription: { plan: 'max', status: 'active', billingInterval: 'monthly', stripeSubscriptionId: null, expiresAt: '2027-01-01T12:00:00.000Z' } })

    expect(screen.getByText(/Your demo account has the Max plan for 7 days, without a payment/)).toBeInTheDocument()
    expect(planOf('Max')).toHaveTextContent('Current')
    expect(screen.getAllByText(/Ends/)[0]).toBeInTheDocument()
    for (const name of ['Choose plan', 'Upgrade', 'Open billing portal', 'Cancel subscription']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
  })

  it('tells when the payment has arrived, and when something went wrong', async () => {
    await show({ address: '/billing?checkout=success', error: 'Unable to load payment history.' })

    expect(screen.getByText('Payment received. Your subscription is now active.')).toBeInTheDocument()
    expect(screen.getByText('Unable to load payment history.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.getByText('No payment history yet.')).toBeInTheDocument()
  })
})
