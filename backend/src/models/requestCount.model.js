const mongoose = require('mongoose');

// One document for each limit and visitor, for example "auth:203.0.113.7".
// The database deletes it when the time is over.
const requestCountSchema = new mongoose.Schema({
   _id: String,
   count: {
      type: Number,
      required: true
   },
   expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 }
   }
}, { versionKey: false });

module.exports = mongoose.model('RequestCount', requestCountSchema);
