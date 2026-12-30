const crypto = require('crypto');
const mongoose = require('mongoose');
const logger = require('./logger');

// One small document for every set of indexes that has been built. Its id is
// the fingerprint of the set.
const BUILDS = 'indexbuilds';

const getFingerprint = (models) => crypto
   .createHash('sha256')
   .update(JSON.stringify(models.map((model) => [model.collection.name, model.schema.indexes()])))
   .digest('hex');

/**
 * Builds the database indexes once after one was added or changed in a model.
 *
 * Mongoose would send all of them again at every start: 95 commands, and a
 * free Atlas cluster allows 100 a second for the whole site. When many
 * serverless instances started at the same time, visitors waited 12 seconds.
 *
 * Two instances may do this at the same time: MongoDB does nothing for an
 * index that is there already.
 */
const buildIndexesIfChanged = async () => {
   const models = Object.values(mongoose.models)
      .sort((a, b) => a.modelName.localeCompare(b.modelName));
   const fingerprint = getFingerprint(models);
   const builds = mongoose.connection.collection(BUILDS);

   if (await builds.findOne({ _id: fingerprint })) return;

   let failed = 0;
   for (const model of models) {
      try {
         await model.createIndexes();
      } catch (err) {
         failed += 1;
         logger.error({ err, model: model.modelName }, 'Could not build an index');
      }
   }

   // Not saved, so the next start tries again.
   if (failed) return;

   await builds.updateOne({ _id: fingerprint }, { $set: { builtAt: new Date() } }, { upsert: true });
   logger.info({ models: models.length }, 'Database indexes built');
};

module.exports = { buildIndexesIfChanged };
