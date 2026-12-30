const { resolvePlanFromPriceId } = require('../config/plans');

/**
 * The only place that knows how Stripe writes a subscription. When Stripe
 * changes its format, as it did with current_period_end, only this file has
 * to change.
 */

// Stripe has finished with these, nothing brings such a subscription back.
const ENDED_STATUSES = ['canceled', 'incomplete_expired'];

const hasEnded = (subscription) => ENDED_STATUSES.includes(subscription?.status);

const getPeriodEnd = (subscription) => {
   const seconds = subscription?.items?.data?.[0]?.current_period_end;
   return seconds ? new Date(seconds * 1000) : null;
};

/**
 * What we save about a subscription, ready for setUserPlan. Null when the
 * price belongs to none of our plans, or when the end date is missing: saved
 * without a date, the plan would never end.
 */
const toUserPlan = (subscription) => {
   const priceId = subscription?.items?.data?.[0]?.price?.id;
   const plan = priceId && resolvePlanFromPriceId(priceId);
   const expiresAt = getPeriodEnd(subscription);
   if (!plan || !expiresAt) return null;

   return {
      plan: plan.planKey,
      billingInterval: plan.interval,
      stripePriceId: priceId,
      status: subscription.status,
      expiresAt
   };
};

// The format depends on the API version the webhook was created with.
const getInvoiceSubscriptionId = (invoice) => (
   invoice.parent?.subscription_details?.subscription ?? invoice.subscription ?? null
);

module.exports = {
   hasEnded,
   getPeriodEnd,
   toUserPlan,
   getInvoiceSubscriptionId
};
