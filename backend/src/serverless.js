// Entry point for serverless hosting (Vercel), server.js is the one for a normal
// server. Nothing runs all the time here: the first request of a new instance
// opens the database connection and the following ones use it again.
process.env.NODE_ENV ||= 'production';

const app = require('./app');
const connectDB = require('./config/db');
const logger = require('./config/logger');
const { getCacheMeta, loadPlanCache } = require('./services/planCache.service');

const PLAN_CACHE_MS = 5 * 60 * 1000;

let connection = null;

module.exports = async (req, res) => {
   try {
      connection ??= connectDB();
      await connection;
      await connectDB.waitForConnection();

      // Every instance keeps its own copy of the plans, and a change in Stripe
      // reaches only one of them. So read them again from time to time.
      const { loadedAt } = getCacheMeta();
      if (loadedAt && Date.now() - loadedAt > PLAN_CACHE_MS) await loadPlanCache();
   } catch (err) {
      logger.error({ err }, 'Database not ready, request refused');
      // The next request tries again.
      connection = null;
      res.writeHead(503, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
         success: false,
         message: 'The database cannot be reached. Please try again in a minute.'
      }));
   }

   return app(req, res);
};
