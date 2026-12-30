const mongoose = require('mongoose');
const env = require('./env');
const logger = require('./logger');
const { buildIndexesIfChanged } = require('./indexes');
const { loadPlanCache } = require('../services/planCache.service');

// Observability only — Mongoose auto-reconnects on its own, these just
// make a mid-life drop/reconnect visible in logs instead of silent.
mongoose.connection.on('disconnected', () => {
   logger.warn('MongoDB disconnected. Mongoose will attempt to reconnect automatically.');
});

mongoose.connection.on('reconnected', () => {
   logger.info('MongoDB reconnected');
});

mongoose.connection.on('error', (err) => {
   logger.error({ err }, 'MongoDB connection error');
});

const connectDB = async () => {
   try {
      await mongoose.connect(env.MONGO_URI, {
         // Not at every start, see config/indexes.js.
         autoIndex: false,
         autoCreate: false,
         // All instances together share the 500 connections of a free cluster.
         maxPoolSize: 10
      });

      logger.info('MongoDB connected');

      await buildIndexesIfChanged();

      // 💎 Load the Stripe-synced plan catalog into memory before the
      // app starts accepting traffic — see services/planCache.service.js.
      // On a brand new environment with no Plan documents yet, this
      // just loads an empty cache (run scripts/syncPlans.js to seed it)
      // rather than failing boot.
      await loadPlanCache();

      logger.info('Plan cache loaded');
   } catch (error) {
      logger.fatal({ err: error }, 'MongoDB connection failed');
      // The caller decides: server.js stops, serverless.js tries again.
      throw error;
   }
};

// A serverless instance sleeps between two requests, and the database closes
// the connection meanwhile. The driver opens it again for the next command.
const waitForConnection = async () => {
   if (mongoose.connection.readyState !== 1) {
      await mongoose.connection.db.command({ ping: 1 });
   }
};

module.exports = connectDB;
module.exports.waitForConnection = waitForConnection;