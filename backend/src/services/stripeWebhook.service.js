const logger = require('../config/logger');
const stripe = require('../config/stripe');

const Payment = require('../models/payment.model');
const User = require('../models/user.model');
const WebhookEvent = require('../models/webhookEvent.model');

const { setUserPlan, markPastDue, downgradeToFree, clearStripeCustomer } = require('./payment.service');
const {
   syncPriceFromStripe,
   upsertProductFromStripe,
   deactivateProduct,
   deactivatePrice
} = require('./planSync.service');
const { createNotification } = require('./notification.service');
const { withTransactionRetry } = require('../utils/mongoTransaction');
const { hasEnded, toUserPlan, getInvoiceSubscriptionId } = require('../utils/stripeSubscription');

/**
 * What happens when Stripe tells us that something changed.
 *
 * Stripe may send an event twice, late, or in the wrong order. So:
 *
 * 1. An event is only a hint. What we save about a subscription is asked from
 *    Stripe at that moment, not taken from the event, which can be days old.
 * 2. Every handler can run again without harm. A payment is found by its
 *    Stripe id and not added twice, a plan is overwritten with the same plan.
 * 3. Stripe is asked before the database transaction starts. A transaction
 *    that waits for another service blocks other writes.
 */

// ---------- helpers ----------

const loadSubscription = async (subscriptionId) => {
   const subscription = await stripe.subscriptions.retrieve(subscriptionId);
   const plan = toUserPlan(subscription);

   // Stripe sends the event again later. Until then the plan may be known.
   if (!plan) {
      throw new Error(`Subscription ${subscriptionId}: unknown price or no end date`);
   }

   return { subscription, plan };
};

// The next subscription of the same person may be running already, so one that
// has ended must not overwrite it.
const saveUserPlan = async (user, { subscription, plan }, session) => {
   if (hasEnded(subscription)) return;

   await setUserPlan(
      {
         userId: user._id,
         stripeCustomerId: subscription.customer,
         stripeSubscriptionId: subscription.id
      },
      plan,
      { session }
   );
};

const findUser = async ({ userId, subscriptionId, customerId }, session) => {
   // Never search for an empty value: it matches every user who has none, and
   // somebody else would get the plan.
   const searches = [
      userId && { _id: userId },
      subscriptionId && { 'subscription.stripeSubscriptionId': subscriptionId },
      customerId && { 'subscription.stripeCustomerId': customerId }
   ].filter(Boolean);

   for (const search of searches) {
      const user = await User.findOne(search).session(session);
      if (user) return user;
   }

   throw new Error('User not found');
};

const findSubscriber = (subscriptionId) => (
   subscriptionId
      ? User.findOne({ 'subscription.stripeSubscriptionId': subscriptionId }).select('_id')
      : null
);

const formatAmount = (amount, currency) => {
   const code = String(currency || 'usd').toUpperCase();
   try {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(amount / 100);
   } catch {
      return `${amount / 100} ${code}`;
   }
};

const describePayment = ({ plan, billingReason, total, currency }) => {
   if (billingReason === 'subscription_cycle') {
      return `Your ${plan} subscription renewal payment was received.`;
   }
   if (billingReason === 'subscription_update') {
      if (total > 0) return `Your ${plan} plan change was charged ${formatAmount(total, currency)} for prorated usage.`;
      if (total < 0) return `A prorated credit of ${formatAmount(-total, currency)} was applied to your account.`;
      return `Your ${plan} plan change was applied with no immediate payment.`;
   }
   return `Your ${plan} subscription payment was received.`;
};

// ---------- plans and prices ----------

const notifySubscribersOfPrice = async ({ planKey, newPrice, effectiveDate, batchSize = 25 }) => {
   const subscribers = await User.find({
      'subscription.plan': planKey,
      'subscription.status': { $in: ['active', 'trialing'] }
   }).select('_id').lean();

   for (let index = 0; index < subscribers.length; index += batchSize) {
      await Promise.all(subscribers.slice(index, index + batchSize).map(({ _id }) => createNotification({
         userId: _id,
         type: 'plan_price_changed',
         title: 'Plan price updated',
         message: `The ${planKey} plan price has changed${newPrice ? ` to ${newPrice}` : ''}${effectiveDate ? ` effective ${effectiveDate}` : ''}.`,
         data: { planKey, newPrice, effectiveDate }
      })));
   }
};

const onPriceChanged = async (price) => {
   await syncPriceFromStripe(price.id);

   const planKey = price.metadata?.planKey || price.lookup_key;
   if (!planKey) return;

   await notifySubscribersOfPrice({
      planKey,
      newPrice: price.unit_amount ? `${price.unit_amount / 100} ${price.currency?.toUpperCase() || 'USD'}` : null,
      effectiveDate: price.metadata?.effectiveDate || null
   });
};

const onPriceDeleted = (price) => deactivatePrice(price.id);

const onProductChanged = (product) => upsertProductFromStripe(product.id);

const onProductDeleted = (product) => deactivateProduct(product.id);

// ---------- payments ----------

const onCheckoutCompleted = async (checkout, event) => {
   if (checkout.mode !== 'subscription') return;

   const loaded = await loadSubscription(checkout.subscription);
   const { subscription, plan } = loaded;
   const invoiceId = subscription.latest_invoice?.id ?? subscription.latest_invoice ?? null;

   await withTransactionRetry(async (session) => {
      const user = await User.findById(checkout.metadata.internalUserId).session(session);
      if (!user) throw new Error('User not found');

      // invoice.paid comes for the same payment. Whichever is second finds
      // the row of the first one.
      await Payment.findOneAndUpdate(
         invoiceId
            ? { $or: [{ stripeSessionId: checkout.id }, { invoiceId }] }
            : { stripeSessionId: checkout.id },
         {
            $setOnInsert: {
               userId: user._id,
               stripeSessionId: checkout.id,
               stripeCustomerId: checkout.customer,
               stripeSubscriptionId: checkout.subscription,
               stripeEventId: event.id,
               invoiceId,
               plan: plan.plan,
               billingInterval: plan.billingInterval,
               amount: checkout.amount_total,
               currency: checkout.currency,
               billingReason: 'subscription_create',
               status: subscription.status === 'active' ? 'paid' : 'pending'
            }
         },
         { upsert: true, session }
      );

      // The message to the user comes with invoice.paid.
      await saveUserPlan(user, loaded, session);
   });
};

// Some payment methods, like a bank debit, fail only after a few days.
const onCheckoutPaymentFailed = async (checkout) => {
   await Payment.updateOne({ stripeSessionId: checkout.id }, { status: 'failed' });
};

const onInvoicePaid = async (invoice, event) => {
   const subscriptionId = getInvoiceSubscriptionId(invoice);
   if (!subscriptionId) return;

   const loaded = await loadSubscription(subscriptionId);
   const { subscription, plan } = loaded;
   const billingReason = invoice.billing_reason || null;
   const total = invoice.total ?? invoice.amount_paid ?? 0;

   await withTransactionRetry(async (session) => {
      const user = await findUser({
         userId: subscription.metadata?.internalUserId,
         subscriptionId,
         customerId: invoice.customer
      }, session);

      await Payment.findOneAndUpdate(
         { invoiceId: invoice.id },
         {
            $setOnInsert: {
               userId: user._id,
               stripeSessionId: null,
               stripeCustomerId: invoice.customer,
               stripeSubscriptionId: subscriptionId,
               stripeEventId: event.id,
               invoiceId: invoice.id,
               plan: plan.plan,
               billingInterval: plan.billingInterval,
               amount: invoice.amount_paid,
               currency: invoice.currency,
               billingReason,
               status: 'paid'
            }
         },
         { upsert: true, session }
      );

      await saveUserPlan(user, loaded, session);

      await createNotification({
         userId: user._id,
         type: 'payment_success',
         title: 'Payment received',
         message: describePayment({ plan: plan.plan, billingReason, total, currency: invoice.currency }),
         data: {
            stripeEventId: event.id,
            invoiceId: invoice.id,
            planKey: plan.plan,
            interval: plan.billingInterval,
            billingReason,
            invoiceTotal: total
         },
         session
      });
   });
};

const onInvoiceFailed = async (invoice, event) => {
   const subscriptionId = getInvoiceSubscriptionId(invoice);
   if (!subscriptionId) return;

   // Not always past_due: the Stripe settings decide if it becomes unpaid or
   // canceled after the last try.
   const { status } = await stripe.subscriptions.retrieve(subscriptionId);
   await markPastDue(subscriptionId, status);

   const user = await findSubscriber(subscriptionId);
   if (!user) return;

   await createNotification({
      userId: user._id,
      type: 'payment_failed',
      title: 'Payment needs attention',
      message: 'Stripe could not complete your subscription payment. Please update your billing method.',
      data: { stripeEventId: event.id, subscriptionId }
   });
};

const onInvoiceUpcoming = async (invoice, event) => {
   const subscriptionId = getInvoiceSubscriptionId(invoice);
   const user = await findSubscriber(subscriptionId);
   if (!user) return;

   await createNotification({
      userId: user._id,
      type: 'renewal_reminder',
      title: 'Subscription renewal reminder',
      message: 'Your subscription is set to renew soon. Review your billing details and plan before the renewal date.',
      data: { stripeEventId: event.id, subscriptionId, invoiceId: invoice.id }
   });
};

// ---------- subscriptions ----------

// Only for the user who still has exactly this subscription. So the first
// event about the end does the work, and all later ones find nobody.
const endSubscription = async (subscriptionId, event) => {
   const user = await findSubscriber(subscriptionId);
   if (!user) return;

   await downgradeToFree(subscriptionId);
   await createNotification({
      userId: user._id,
      type: 'subscription_changed',
      title: 'Subscription canceled',
      message: 'Your subscription has been canceled and your account is now on the free plan.',
      data: { stripeEventId: event.id, subscriptionId }
   });
};

const onSubscriptionDeleted = ({ id }, event) => endSubscription(id, event);

const onSubscriptionChanged = async ({ id }, event) => {
   const loaded = await loadSubscription(id);
   const { subscription, plan } = loaded;

   if (hasEnded(subscription)) {
      await endSubscription(id, event);
      return;
   }

   await withTransactionRetry(async (session) => {
      const user = await findUser({
         userId: subscription.metadata?.internalUserId,
         subscriptionId: id,
         customerId: subscription.customer
      }, session);
      const { status: oldStatus, plan: oldPlan } = user.subscription || {};

      await saveUserPlan(user, loaded, session);

      // For a new plan on an active subscription the message about the
      // payment is enough.
      const isNewStatus = oldStatus && oldStatus !== subscription.status;
      const isNewPlan = oldPlan && oldPlan !== plan.plan && oldStatus && oldStatus !== 'active';
      if (!isNewStatus && !isNewPlan) return;

      await createNotification({
         userId: user._id,
         type: 'subscription_changed',
         title: 'Subscription updated',
         message: `Your subscription is now ${subscription.status} on the ${plan.plan} plan.`,
         data: { stripeEventId: event.id, subscriptionId: id, planKey: plan.plan, interval: plan.billingInterval },
         session
      });
   });
};

const onTrialEnding = async ({ id }, event) => {
   const user = await findSubscriber(id);
   if (!user) return;

   await createNotification({
      userId: user._id,
      type: 'trial_ending_soon',
      title: 'Trial ending soon',
      message: 'Your trial is ending soon. Make sure your payment method is ready for renewal.',
      data: { stripeEventId: event.id, subscriptionId: id }
   });
};

const onCustomerDeleted = (customer) => clearStripeCustomer(customer.id);

// ---------- which event goes where ----------

// Not here on purpose: payment_intent.* tells about the same payments as
// checkout.session.* and invoice.*, everything would run twice.
const handlers = {
   'price.created': onPriceChanged,
   'price.updated': onPriceChanged,
   'price.deleted': onPriceDeleted,
   'product.created': onProductChanged,
   'product.updated': onProductChanged,
   'product.deleted': onProductDeleted,

   'checkout.session.completed': onCheckoutCompleted,
   'checkout.session.async_payment_failed': onCheckoutPaymentFailed,
   'invoice.paid': onInvoicePaid,
   'invoice.payment_succeeded': onInvoicePaid,
   'invoice.payment_failed': onInvoiceFailed,
   'invoice.upcoming': onInvoiceUpcoming,

   'customer.subscription.created': onSubscriptionChanged,
   'customer.subscription.updated': onSubscriptionChanged,
   'customer.subscription.deleted': onSubscriptionDeleted,
   'customer.subscription.trial_will_end': onTrialEnding,
   'customer.deleted': onCustomerDeleted
};

// A list of what Stripe sent, to look things up later. Nothing depends on it.
const recordEvent = async ({ id, type }) => {
   try {
      await WebhookEvent.create({ eventId: id, eventType: type });
   } catch (err) {
      if (err.code === 11000) {
         logger.warn({ eventType: type, eventId: id }, 'Stripe sent this event again');
      } else {
         logger.error({ err, eventType: type, eventId: id }, 'Could not record the Stripe event');
      }
   }
};

/** Does what the event asks for. Events nobody handles are ignored. */
const handleStripeEvent = async (event) => {
   const handler = handlers[event.type];
   if (!handler) return;

   await recordEvent(event);
   await handler(event.data.object, event);
   logger.info({ eventType: event.type, eventId: event.id }, 'Stripe event handled');
};

module.exports = { handleStripeEvent };
