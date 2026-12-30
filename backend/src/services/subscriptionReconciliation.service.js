const stripe = require('../config/stripe');
const User = require('../models/user.model');
const { setUserPlan } = require('./payment.service');
const { toUserPlan } = require('../utils/stripeSubscription');

const listAllSubscriptions = async (stripeClient = stripe) => {
   const subscriptions = [];

   for await (const subscription of stripeClient.subscriptions.list({
      status: 'all',
      limit: 100
   })) {
      subscriptions.push(subscription);
   }

   return subscriptions;
};

const reconcileSubscriptions = async ({ stripeClient = stripe, dryRun = false } = {}) => {
   const subscriptions = await listAllSubscriptions(stripeClient);
   const report = {
      scanned: subscriptions.length,
      matched: 0,
      updated: 0,
      mismatches: [],
      skipped: [],
      errors: []
   };

   for (const subscription of subscriptions) {
      const userId = subscription.metadata?.internalUserId;
      const plan = toUserPlan(subscription);

      if (!userId || !plan) {
         report.skipped.push({
            subscriptionId: subscription.id,
            reason: !userId ? 'missing metadata.internalUserId' : 'unknown price or no end date'
         });
         continue;
      }

      const user = await User.findById(userId).select('subscription');
      if (!user) {
         report.errors.push({ subscriptionId: subscription.id, reason: `user ${userId} not found` });
         continue;
      }

      report.matched += 1;
      const local = user.subscription || {};
      const mismatch = local.plan !== plan.plan
         || local.billingInterval !== plan.billingInterval
         || local.status !== plan.status
         || local.stripeSubscriptionId !== subscription.id
         || local.stripePriceId !== plan.stripePriceId;

      if (!mismatch) continue;

      report.mismatches.push({
         userId: user._id.toString(),
         subscriptionId: subscription.id,
         before: {
            plan: local.plan,
            billingInterval: local.billingInterval,
            status: local.status,
            stripeSubscriptionId: local.stripeSubscriptionId,
            stripePriceId: local.stripePriceId
         },
         after: {
            plan: plan.plan,
            billingInterval: plan.billingInterval,
            status: plan.status,
            stripeSubscriptionId: subscription.id,
            stripePriceId: plan.stripePriceId
         }
      });

      if (!dryRun) {
         await setUserPlan(
            {
               userId: user._id,
               stripeCustomerId: subscription.customer,
               stripeSubscriptionId: subscription.id
            },
            plan
         );
         report.updated += 1;
      }
   }

   return report;
};

module.exports = {
   listAllSubscriptions,
   reconcileSubscriptions
};