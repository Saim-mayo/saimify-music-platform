const express = require('express');
const env = require('../config/env');
const logger = require('../config/logger');
const stripe = require('../config/stripe');
const { handleStripeEvent } = require('../services/stripeWebhook.service');

const router = express.Router();

// The signature is calculated from the exact bytes of the body, so this route
// needs the raw body and not the parsed JSON.
router.post('/', express.raw({ type: 'application/json' }), async (req, res) => {
   let event;

   try {
      event = stripe.webhooks.constructEvent(
         req.body,
         req.headers['stripe-signature'],
         env.STRIPE_WEBHOOK_SECRET
      );
   } catch (err) {
      logger.error({ err }, 'Stripe webhook with a wrong signature');
      return res.status(400).send(`Webhook Error: ${err.message}`);
   }

   try {
      await handleStripeEvent(event);
      return res.json({ received: true });
   } catch (err) {
      logger.error({ err, eventType: event.type, eventId: event.id }, 'Stripe event failed');
      // Stripe sends the event again later, every handler can run twice.
      return res.status(500).json({ success: false, message: err.message });
   }
});

module.exports = router;
