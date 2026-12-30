const request = require('supertest');

// The webhook route only needs stripe.webhooks.constructEvent (signature
// verification) and stripe.subscriptions.retrieve (to read the full
// subscription after a checkout/invoice event). Mocking the Stripe SDK
// client itself means these tests never make a real network call to
// Stripe, and each test controls exactly what "Stripe" hands back.
jest.mock('../src/config/stripe', () => ({
   webhooks: { constructEvent: jest.fn() },
   subscriptions: { retrieve: jest.fn() }
}));

const stripe = require('../src/config/stripe');
const { connect, closeDatabase, clearDatabase } = require('./testDb');

let app;
let User;
let Payment;
let Notification;
let WebhookEvent;
let Plan;
let loadPlanCache;

const PRICE_ID = 'price_test_pro_monthly';
const CUSTOMER_ID = 'cus_test_123';
const SUBSCRIPTION_ID = 'sub_test_123';

beforeAll(async () => {
   await connect();
   app = require('../src/app');
   User = require('../src/models/user.model');
   Payment = require('../src/models/payment.model');
   Notification = require('../src/models/notification.model');
   WebhookEvent = require('../src/models/webhookEvent.model');
   Plan = require('../src/models/plan.model');
   ({ loadPlanCache } = require('../src/services/planCache.service'));
   // Wait for the index builds: they lock a new collection, and the first transaction can then fail.
   await Promise.all([User, Payment, Notification, WebhookEvent, Plan].map((model) => model.init()));
});

afterEach(async () => {
   await clearDatabase();
   jest.clearAllMocks();
});

afterAll(async () => {
   await closeDatabase();
});

/**
 * Seeds a single "Pro" Plan document with one active monthly price, then
 * loads it into the in-memory plan cache the webhook handler reads from
 * (resolvePlanFromPriceId) — mirrors what src/config/db.js's connectDB()
 * does at real boot, which testDb.js's connect() deliberately skips.
 */
const seedPlan = async () => {
   await Plan.create({
      planKey: 'pro',
      name: 'Pro',
      level: 1,
      stripeProductId: 'prod_test_pro',
      prices: [
         {
            stripePriceId: PRICE_ID,
            interval: 'monthly',
            amount: 999,
            currency: 'usd',
            active: true
         }
      ],
      isActive: true
   });
   await loadPlanCache();
};

const createUser = async (overrides = {}) =>
   User.create({
      username: `user_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      email: `user_${Date.now()}_${Math.random().toString(36).slice(2, 8)}@example.com`,
      password: 'hashed_password_not_used_directly',
      isEmailVerified: true,
      ...overrides
   });

const postWebhook = (event) => {
   stripe.webhooks.constructEvent.mockReturnValue(event);
   return request(app)
      .post('/api/webhook')
      // Body content doesn't matter — constructEvent is mocked to return
      // `event` regardless of input. The route requires SOME raw body
      // and a stripe-signature header to reach that call at all.
      .set('stripe-signature', 'test-signature')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ id: event.id }));
};

const PERIOD_END = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

const makeSubscription = (overrides = {}) => ({
   id: SUBSCRIPTION_ID,
   customer: CUSTOMER_ID,
   status: 'active',
   items: { data: [{ price: { id: PRICE_ID }, current_period_end: PERIOD_END }] },
   latest_invoice: 'in_test_123',
   ...overrides
});

describe('POST /api/webhook — signature verification', () => {
   it('rejects a request with an invalid/unverifiable signature', async () => {
      stripe.webhooks.constructEvent.mockImplementation(() => {
         throw new Error('No signatures found matching the expected signature for payload');
      });

      const res = await request(app)
         .post('/api/webhook')
         .set('stripe-signature', 'bad-signature')
         .set('Content-Type', 'application/json')
         .send(JSON.stringify({ foo: 'bar' }));

      expect(res.status).toBe(400);
      expect(res.text).toMatch(/Webhook Error/);
   });
});

describe('POST /api/webhook — event whitelist', () => {
   it('acknowledges but no-ops an event type that is not whitelisted', async () => {
      const res = await postWebhook({
         id: 'evt_unhandled_1',
         type: 'payment_intent.succeeded',
         data: { object: {} }
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ received: true });
   });
});

describe('POST /api/webhook — checkout.session.completed', () => {
   it('activates the plan and creates a Payment row on first checkout', async () => {
      await seedPlan();
      const user = await createUser();

      stripe.subscriptions.retrieve.mockResolvedValue(makeSubscription());

      const res = await postWebhook({
         id: 'evt_checkout_1',
         type: 'checkout.session.completed',
         data: {
            object: {
               id: 'cs_test_123',
               mode: 'subscription',
               customer: CUSTOMER_ID,
               subscription: SUBSCRIPTION_ID,
               amount_total: 999,
               currency: 'usd',
               metadata: { internalUserId: user._id.toString() }
            }
         }
      });

      expect(res.status).toBe(200);

      const updatedUser = await User.findById(user._id);
      expect(updatedUser.subscription.plan).toBe('pro');
      expect(updatedUser.subscription.status).toBe('active');
      expect(updatedUser.subscription.stripeCustomerId).toBe(CUSTOMER_ID);
      expect(updatedUser.subscription.stripeSubscriptionId).toBe(SUBSCRIPTION_ID);

      const payment = await Payment.findOne({ stripeSessionId: 'cs_test_123' });
      expect(payment).toBeTruthy();
      expect(payment.status).toBe('paid');
      expect(payment.plan).toBe('pro');
      expect(payment.amount).toBe(999);

      const notifications = await Notification.find({ 'data.stripeEventId': 'evt_checkout_1' });
      expect(notifications).toHaveLength(0);
   });

   it('ignores one-time (non-subscription) checkout sessions', async () => {
      await seedPlan();

      const res = await postWebhook({
         id: 'evt_checkout_onetime',
         type: 'checkout.session.completed',
         data: {
            object: { id: 'cs_test_onetime', mode: 'payment' }
         }
      });

      expect(res.status).toBe(200);
      expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
   });

   it('is idempotent — replaying the same event twice does not create a second Payment row', async () => {
      await seedPlan();
      const user = await createUser();
      stripe.subscriptions.retrieve.mockResolvedValue(makeSubscription());

      const event = {
         id: 'evt_checkout_replay',
         type: 'checkout.session.completed',
         data: {
            object: {
               id: 'cs_test_replay',
               mode: 'subscription',
               customer: CUSTOMER_ID,
               subscription: SUBSCRIPTION_ID,
               amount_total: 999,
               currency: 'usd',
               metadata: { internalUserId: user._id.toString() }
            }
         }
      };

      const first = await postWebhook(event);
      const second = await postWebhook(event);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);

      const payments = await Payment.find({ stripeSessionId: 'cs_test_replay' });
      expect(payments).toHaveLength(1);

      const events = await WebhookEvent.find({ eventId: 'evt_checkout_replay' });
      expect(events).toHaveLength(1);
   });
});

describe('POST /api/webhook — invoice.payment_failed', () => {
   it('syncs the subscription status Stripe actually reports (e.g. past_due)', async () => {
      await seedPlan();
      const user = await createUser({
         subscription: {
            plan: 'pro',
            stripeCustomerId: CUSTOMER_ID,
            stripeSubscriptionId: SUBSCRIPTION_ID,
            status: 'active'
         }
      });

      stripe.subscriptions.retrieve.mockResolvedValue(
         makeSubscription({ status: 'past_due' })
      );

      const res = await postWebhook({
         id: 'evt_invoice_failed_1',
         type: 'invoice.payment_failed',
         data: {
            object: { subscription: SUBSCRIPTION_ID }
         }
      });

      expect(res.status).toBe(200);

      const updatedUser = await User.findById(user._id);
      expect(updatedUser.subscription.status).toBe('past_due');
   });
});

describe('POST /api/webhook — customer.subscription.deleted', () => {
   it('downgrades the user to the free plan', async () => {
      await seedPlan();
      const user = await createUser({
         subscription: {
            plan: 'pro',
            stripeCustomerId: CUSTOMER_ID,
            stripeSubscriptionId: SUBSCRIPTION_ID,
            status: 'active'
         }
      });

      const res = await postWebhook({
         id: 'evt_sub_deleted_1',
         type: 'customer.subscription.deleted',
         data: {
            object: { id: SUBSCRIPTION_ID }
         }
      });

      expect(res.status).toBe(200);

      const updatedUser = await User.findById(user._id);
      expect(updatedUser.subscription.plan).toBe('free');
      expect(updatedUser.subscription.status).toBe('canceled');
      expect(updatedUser.subscription.stripeSubscriptionId).toBeNull();
      // Customer ID is deliberately preserved — see payment.service.js's
      // downgradeToFree() comment.
      expect(updatedUser.subscription.stripeCustomerId).toBe(CUSTOMER_ID);
   });
});

describe('POST /api/webhook — invoice.paid', () => {
   it('creates a Payment row and syncs the subscription status on invoice payment', async () => {
      await seedPlan();
      const user = await createUser({
         subscription: {
            plan: 'pro',
            billingInterval: 'monthly',
            status: 'active',
            stripeCustomerId: CUSTOMER_ID,
            stripeSubscriptionId: SUBSCRIPTION_ID
         }
      });

      stripe.subscriptions.retrieve.mockResolvedValue(makeSubscription());

      const res = await postWebhook({
         id: 'evt_invoice_paid_1',
         type: 'invoice.paid',
         data: {
            object: {
               id: 'in_test_123',
               customer: CUSTOMER_ID,
               subscription: SUBSCRIPTION_ID,
               amount_paid: 999,
               currency: 'usd'
            }
         }
      });

      expect(res.status).toBe(200);

      const payment = await Payment.findOne({ invoiceId: 'in_test_123' });
      expect(payment).toBeTruthy();
      expect(payment.amount).toBe(999);
      expect(payment.status).toBe('paid');
      expect(payment.plan).toBe('pro');
      expect(payment.stripeCustomerId).toBe(CUSTOMER_ID);

      const notification = await Notification.findOne({ 'data.invoiceId': 'in_test_123' });
      expect(notification).toBeTruthy();
      expect(notification.type).toBe('payment_success');
      expect(notification.message).toBe('Your pro subscription payment was received.');

      const updatedUser = await User.findById(user._id);
      expect(updatedUser.subscription.status).toBe('active');
      expect(updatedUser.subscription.plan).toBe('pro');
   });

   it('creates a prorated payment notification for subscription updates with a billing reason', async () => {
      await seedPlan();
      await createUser({
         subscription: {
            plan: 'pro',
            billingInterval: 'monthly',
            status: 'active',
            stripeCustomerId: CUSTOMER_ID,
            stripeSubscriptionId: SUBSCRIPTION_ID
         }
      });

      stripe.subscriptions.retrieve.mockResolvedValue(makeSubscription());

      const res = await postWebhook({
         id: 'evt_invoice_paid_update_1',
         type: 'invoice.paid',
         data: {
            object: {
               id: 'in_test_456',
               customer: CUSTOMER_ID,
               subscription: SUBSCRIPTION_ID,
               amount_paid: 250,
               currency: 'usd',
               billing_reason: 'subscription_update'
            }
         }
      });

      expect(res.status).toBe(200);

      const notification = await Notification.findOne({ 'data.invoiceId': 'in_test_456' });
      expect(notification).toBeTruthy();
      expect(notification.type).toBe('payment_success');
      expect(notification.message).toContain('charged $2.50 for prorated usage');
   });

   it('does not create duplicate payment notifications for repeated invoice.paid deliveries', async () => {
      await seedPlan();
      await createUser({
         subscription: {
            plan: 'pro',
            billingInterval: 'monthly',
            status: 'active',
            stripeCustomerId: CUSTOMER_ID,
            stripeSubscriptionId: SUBSCRIPTION_ID
         }
      });

      stripe.subscriptions.retrieve.mockResolvedValue(makeSubscription());

      const invoiceEvent = {
         id: 'evt_invoice_paid_repeat',
         type: 'invoice.paid',
         data: {
            object: {
               id: 'in_test_789',
               customer: CUSTOMER_ID,
               subscription: SUBSCRIPTION_ID,
               amount_paid: 1000,
               currency: 'usd',
               billing_reason: 'subscription_cycle'
            }
         }
      };

      const first = await postWebhook(invoiceEvent);
      const second = await postWebhook({
         ...invoiceEvent,
         id: 'evt_invoice_paid_repeat_2'
      });

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);

      const notifications = await Notification.find({ 'data.invoiceId': 'in_test_789' });
      expect(notifications).toHaveLength(1);
   });
});

describe('POST /api/webhook — customer.subscription.updated', () => {
   it('reconciles a free local user when Stripe reports an active subscription', async () => {
      await seedPlan();
      const user = await createUser({
         subscription: {
            plan: 'free',
            billingInterval: null,
            status: 'free',
            stripeCustomerId: CUSTOMER_ID,
            stripeSubscriptionId: null
         }
      });

      const activeSubscription = makeSubscription({
         metadata: { internalUserId: user._id.toString() }
      });
      stripe.subscriptions.retrieve.mockResolvedValue(activeSubscription);

      const res = await postWebhook({
         id: 'evt_sub_updated_reconcile_free',
         type: 'customer.subscription.updated',
         data: { object: activeSubscription }
      });

      expect(res.status).toBe(200);

      const updatedUser = await User.findById(user._id);
      expect(updatedUser.subscription).toMatchObject({
         plan: 'pro',
         billingInterval: 'monthly',
         status: 'active',
         stripeCustomerId: CUSTOMER_ID,
         stripeSubscriptionId: SUBSCRIPTION_ID,
         stripePriceId: PRICE_ID
      });
   });

   it('syncs the updated subscription status and plan details', async () => {
      await seedPlan();
      const user = await createUser({
         subscription: {
            plan: 'pro',
            billingInterval: 'monthly',
            status: 'active',
            stripeCustomerId: CUSTOMER_ID,
            stripeSubscriptionId: SUBSCRIPTION_ID
         }
      });

      const updatedSubscription = makeSubscription({ status: 'past_due' });
      stripe.subscriptions.retrieve.mockResolvedValue(updatedSubscription);

      const res = await postWebhook({
         id: 'evt_sub_updated_1',
         type: 'customer.subscription.updated',
         data: {
            object: updatedSubscription
         }
      });

      expect(res.status).toBe(200);

      const updatedUser = await User.findById(user._id);
      expect(updatedUser.subscription.status).toBe('past_due');
      expect(updatedUser.subscription.plan).toBe('pro');
      expect(updatedUser.subscription.billingInterval).toBe('monthly');
      expect(updatedUser.subscription.expiresAt).toEqual(new Date(PERIOD_END * 1000));
   });

   it('gives the plan to nobody when the subscription belongs to no user', async () => {
      await seedPlan();
      // Has no customer id, so a search for an empty one would find this user.
      const stranger = await createUser();
      const unknown = makeSubscription({ id: 'sub_unknown', customer: null });
      stripe.subscriptions.retrieve.mockResolvedValue(unknown);

      const res = await postWebhook({
         id: 'evt_sub_unknown',
         type: 'customer.subscription.updated',
         data: { object: unknown }
      });

      expect(res.status).toBe(500);
      expect((await User.findById(stranger._id)).subscription.plan).toBe('free');
   });

   it('saves nothing when the end date is missing, because the plan would never end', async () => {
      await seedPlan();
      const user = await createUser();
      const endless = makeSubscription({
         metadata: { internalUserId: user._id.toString() },
         items: { data: [{ price: { id: PRICE_ID } }] }
      });
      stripe.subscriptions.retrieve.mockResolvedValue(endless);

      const res = await postWebhook({
         id: 'evt_sub_endless',
         type: 'customer.subscription.updated',
         data: { object: endless }
      });

      expect(res.status).toBe(500);
      expect((await User.findById(user._id)).subscription.plan).toBe('free');
   });
});

describe('POST /api/webhook — invoice.upcoming', () => {
   it.each([
      ['the present format', { parent: { subscription_details: { subscription: SUBSCRIPTION_ID } } }],
      ['the older format', { subscription: SUBSCRIPTION_ID }]
   ])('reminds the user of the renewal, invoice in %s', async (_, invoice) => {
      const user = await createUser({ subscription: { plan: 'pro', status: 'active', stripeSubscriptionId: SUBSCRIPTION_ID } });

      const res = await postWebhook({
         id: 'evt_upcoming',
         type: 'invoice.upcoming',
         data: { object: { id: 'in_next', ...invoice } }
      });

      expect(res.status).toBe(200);
      expect(await Notification.countDocuments({ recipientId: user._id, type: 'renewal_reminder' })).toBe(1);
   });
});

// Stripe does not promise the order of events, and it sends an event again for
// up to three days when we did not answer.
describe('POST /api/webhook — events that arrive late', () => {
   const subscribed = (subscriptionId) => createUser({
      subscription: {
         plan: 'pro',
         billingInterval: 'monthly',
         status: 'active',
         stripeCustomerId: CUSTOMER_ID,
         stripeSubscriptionId: subscriptionId
      }
   });

   beforeEach(seedPlan);

   it('does not give a cancelled plan back', async () => {
      const user = await subscribed(SUBSCRIPTION_ID);
      const beforeTheEnd = makeSubscription({ metadata: { internalUserId: user._id.toString() } });
      stripe.subscriptions.retrieve.mockResolvedValue({ ...beforeTheEnd, status: 'canceled' });

      await postWebhook({
         id: 'evt_end',
         type: 'customer.subscription.deleted',
         data: { object: { ...beforeTheEnd, status: 'canceled' } }
      });
      const res = await postWebhook({
         id: 'evt_late_update',
         type: 'customer.subscription.updated',
         data: { object: beforeTheEnd }
      });

      expect(res.status).toBe(200);
      const { subscription } = await User.findById(user._id);
      expect(subscription).toMatchObject({ plan: 'free', status: 'canceled', stripeSubscriptionId: null });
      expect(await Notification.countDocuments({ recipientId: user._id, title: 'Subscription canceled' })).toBe(1);
   });

   // Stripe sends no customer.subscription.deleted for this one.
   it('ends a subscription whose first payment never came', async () => {
      const user = await subscribed(SUBSCRIPTION_ID);
      const expired = makeSubscription({ status: 'incomplete_expired' });
      stripe.subscriptions.retrieve.mockResolvedValue(expired);

      const res = await postWebhook({
         id: 'evt_expired',
         type: 'customer.subscription.updated',
         data: { object: expired }
      });

      expect(res.status).toBe(200);
      const { subscription } = await User.findById(user._id);
      expect(subscription).toMatchObject({ plan: 'free', stripeSubscriptionId: null });
   });

   it.each([
      ['invoice.paid', { id: 'in_old', customer: CUSTOMER_ID, subscription: 'sub_old', amount_paid: 999, currency: 'usd' }],
      ['checkout.session.completed', { id: 'cs_old', mode: 'subscription', customer: CUSTOMER_ID, subscription: 'sub_old', amount_total: 999, currency: 'usd' }]
   ])('%s of an old subscription records the payment and leaves the new subscription alone', async (type, object) => {
      const user = await subscribed('sub_new');
      const metadata = { internalUserId: user._id.toString() };
      stripe.subscriptions.retrieve.mockResolvedValue(
         makeSubscription({ id: 'sub_old', status: 'canceled', latest_invoice: 'in_old', metadata })
      );

      const res = await postWebhook({ id: `evt_${type}`, type, data: { object: { ...object, metadata } } });

      expect(res.status).toBe(200);
      const { subscription } = await User.findById(user._id);
      expect(subscription).toMatchObject({ plan: 'pro', status: 'active', stripeSubscriptionId: 'sub_new' });
      expect(await Payment.countDocuments({ stripeSubscriptionId: 'sub_old' })).toBe(1);
   });
});

describe('POST /api/webhook — customer.subscription.trial_will_end', () => {
   it('tells the user that the trial ends', async () => {
      const user = await createUser({ subscription: { plan: 'pro', status: 'trialing', stripeSubscriptionId: SUBSCRIPTION_ID } });

      const res = await postWebhook({
         id: 'evt_trial',
         type: 'customer.subscription.trial_will_end',
         data: { object: { id: SUBSCRIPTION_ID } }
      });

      expect(res.status).toBe(200);
      expect(await Notification.countDocuments({ recipientId: user._id, type: 'trial_ending_soon' })).toBe(1);
   });
});

describe('POST /api/webhook — customer.deleted', () => {
   it('clears Stripe customer data and resets the user to free', async () => {
      await seedPlan();
      const user = await createUser({
         subscription: {
            plan: 'pro',
            billingInterval: 'monthly',
            status: 'active',
            stripeCustomerId: CUSTOMER_ID,
            stripeSubscriptionId: SUBSCRIPTION_ID
         }
      });

      const res = await postWebhook({
         id: 'evt_customer_deleted_1',
         type: 'customer.deleted',
         data: {
            object: { id: CUSTOMER_ID }
         }
      });

      expect(res.status).toBe(200);

      const updatedUser = await User.findById(user._id);
      expect(updatedUser.subscription.plan).toBe('free');
      expect(updatedUser.subscription.status).toBe('canceled');
      expect(updatedUser.subscription.stripeCustomerId).toBeNull();
      expect(updatedUser.subscription.stripeSubscriptionId).toBeNull();
   });
});