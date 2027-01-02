const mongoose = require('mongoose');

// Also true for old songs, which have no source.
function isUpload() {
   return this.source !== 'youtube';
}

const musicSchema = new mongoose.Schema({

  

   // 🔒 Never part of a normal query: with filePath and the public ImageKit
   // address anybody could load the audio file directly, also of a premium
   // song. Only the streaming code asks for it with '+filePath'.
   fileId: {
      type: String,
      required: isUpload,
      select: false
   },

   filePath: {
      type: String,
      required: isUpload,
      select: false
   },

   // 'youtube' songs have no file of ours. They play in the YouTube player.
   source: {
      type: String,
      enum: ['upload', 'youtube'],
      default: 'upload'
   },

   youtubeId: {
      type: String,
      match: /^[A-Za-z0-9_-]{11}$/,
      required: function () {
         return this.source === 'youtube';
      }
   },

   // The singer, where it is not the account the song belongs to.
   artistName: {
      type: String,
      trim: true
   },

   // Size of the audio file in bytes, as ImageKit reports it after the
   // upload. Empty for songs from before this field existed.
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

// The same video is one song. Uploads have no youtubeId and are not looked at.
musicSchema.index(
   { youtubeId: 1 },
   { unique: true, partialFilterExpression: { youtubeId: { $type: 'string' } } }
);

// Rule of YouTube: its songs cost nothing and are never downloaded. Set here,
// so that no form and no admin page can change it.
musicSchema.pre('validate', function () {
   if (this.source === 'youtube') {
      this.premiumOnly = false;
      this.allowDownload = false;
   }
});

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

const Music = mongoose.model('Music', musicSchema);

// What a list of songs needs to show and play one.
Music.CARD_FIELDS = 'title artist artistName source youtubeId coverUrl';

// The long lists of Home and of the search: also what they sort by, and what the player tells about a song.
Music.LIST_FIELDS = `${Music.CARD_FIELDS} genre playCount premiumOnly allowDownload createdAt`;

// For a sort: first the songs everybody knows, which play through YouTube, and
// of these the ones that are played most. 'youtube' comes before 'upload' and
// before no source at all, as old songs have it.
Music.KNOWN_FIRST = { source: -1, playCount: -1, _id: 1 };

module.exports = Music;