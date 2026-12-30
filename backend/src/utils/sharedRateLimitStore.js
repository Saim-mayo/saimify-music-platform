const RequestCount = require('../models/requestCount.model');

/**
 * Counts the requests of a limit in the database, for express-rate-limit.
 *
 * The hosting starts several instances of the server. With counts in memory
 * every instance has a limit of its own, and a new instance starts at zero.
 *
 * It costs one database call per request. So it is only for routes that a
 * visitor rarely needs, and where many tries mean trouble.
 */
class SharedRateLimitStore {
   constructor(name) {
      this.name = name;
   }

   init({ windowMs }) {
      this.windowMs = windowMs;
   }

   // One step in the database, so requests at the same moment all count. The
   // time comes from the database too, the clocks of two instances can differ.
   async increment(key) {
      const isRunning = { $gt: ['$expiresAt', '$$NOW'] };

      const { count, expiresAt } = await RequestCount.findOneAndUpdate(
         { _id: `${this.name}:${key}` },
         [{
            $set: {
               count: { $cond: [isRunning, { $add: ['$count', 1] }, 1] },
               expiresAt: { $cond: [isRunning, '$expiresAt', { $add: ['$$NOW', this.windowMs] }] }
            }
         }],
         { upsert: true, returnDocument: 'after', updatePipeline: true }
      ).lean();

      return { totalHits: count, resetTime: expiresAt };
   }

   async decrement(key) {
      await RequestCount.updateOne(
         { _id: `${this.name}:${key}`, count: { $gt: 0 } },
         { $inc: { count: -1 } }
      );
   }

   async resetKey(key) {
      await RequestCount.deleteOne({ _id: `${this.name}:${key}` });
   }
}

module.exports = SharedRateLimitStore;
