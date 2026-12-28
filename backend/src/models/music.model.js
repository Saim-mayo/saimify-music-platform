const mongoose = require('mongoose');

const musicSchema = new mongoose.Schema({

  

   // 🔒 Never part of a normal query: with filePath and the public ImageKit
   // address anybody could load the audio file directly, also of a premium
   // song. Only the streaming code asks for it with '+filePath'.
   fileId: {
      type: String,
      required: true,
      select: false
   },

   filePath: {
      type: String,
      required: true,
      select: false
   },

   // Cached byte size of the uploaded audio file, taken from ImageKit's
   // upload response. Lets range-request streaming build Content-Range
   // headers without an axios.head() call per chunk. Optional/nullable
   // for songs uploaded before this field existed — the controller falls
   // back to a HEAD request if it's missing.
   fileSize: {
      type: Number,
      default: null
   },

   coverUrl: {
      type: String,
      default: ''
   },

   coverFileId: {
      type: String,
      default: ''
   },

   title: {
      type: String,
      required: true
   },

   artist: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
   },
   status: {
      type: String,
      enum: [
         'processing',
         'active',
         'disabled'
      ],
      default: 'processing',
      index: true
   },

   playCount: {
      type: Number,
      default: 0,
      index: true
   },
   genre: {
      type: String,
      enum: require('../constants/musicGenres').MUSIC_GENRES,
      default: null,
      index: true
   },
   visibility: {
      type: String,
      enum: ['public', 'private', 'unlisted'],
      default: 'public',
      index: true
   },
   premiumOnly: {
      type: Boolean,
      default: false,
      index: true
   },
   allowDownload: {
      type: Boolean,
      default: true
   },
   isDeleted: {
      type: Boolean,
      default: false,
      index: true
   },
   processingFinished: {
      type: Boolean,
      default: true
   },
   disabledReason: {
      type: String,
      default: ''
   },

   deletedAt: {
      type: Date,
      default: null
   },

}, { timestamps: true });

musicSchema.index({ title: 'text' });
musicSchema.index({ artist: 1, createdAt: -1 });
musicSchema.index({ playCount: -1 });
musicSchema.index({
   status: 1,
   visibility: 1,
   isDeleted: 1
});

musicSchema.index({
   artist: 1,
   status: 1
});

module.exports = mongoose.model('Music', musicSchema);