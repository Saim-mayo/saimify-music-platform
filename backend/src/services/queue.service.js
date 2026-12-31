const mongoose = require('mongoose');
const QueueModel = require('../models/queue.model');
const MusicModel = require('../models/music.model');
const AppError = require('../utils/appError');
const { visibleTo } = require('../utils/accessControl');

/**
 * What a user can see of a queue. A song that has become private is only left
 * out here, so it is back as soon as it is public again.
 *
 * currentIndex: the same song as before, or the next one that is left.
 * places: where the songs of this answer stand in the whole queue.
 */
const getVisibleQueue = async ({ user, queue, currentIndex }) => {
   const songs = await MusicModel.find({ _id: { $in: queue }, ...visibleTo(user) })
      .select(`${MusicModel.CARD_FIELDS} visibility playCount`)
      .populate('artist', 'username avatar');
   const songById = new Map(songs.map((song) => [String(song._id), song]));

   const ids = queue.map(String);
   const places = [...ids.keys()].filter((place) => songById.has(ids[place]));
   const songsBefore = places.filter((place) => place < currentIndex).length;

   return {
      queue: places.map((place) => songById.get(ids[place])),
      currentIndex: Math.max(0, Math.min(songsBefore, places.length - 1)),
      places
   };
};

const addToQueueService = async ({ userId, songId }) => {

   // ✅ VALIDATE ID
   if (!mongoose.Types.ObjectId.isValid(songId)) {
      throw new AppError('Invalid songId', 400);
   }

   // ✅ CHECK SONG EXISTS
   const song = await MusicModel.findOne({ _id: songId, ...visibleTo(userId) }).lean();
   if (!song) {
      throw new AppError('Song not found', 404);
   }

   let queueDoc = await QueueModel.findOne({ user: userId });

   if (!queueDoc) {
      queueDoc = await QueueModel.create({
         user: userId,
         queue: [songId],
         currentIndex: 0,
         isShuffle: false,
         repeatMode: 'off'
      });
   } else {

      // ✅ PREVENT DUPLICATES
      queueDoc.queue.addToSet(songId);

      await queueDoc.save();
   }

   return getVisibleQueue(queueDoc);
};


const getCurrentSongService = async (userId) => {

   const queueDoc = await QueueModel.findOne({ user: userId });
   const visible = queueDoc && await getVisibleQueue(queueDoc);

   if (!visible?.queue.length) {
      return {
         currentIndex: 0,
         song: null
      };
   }

   return {
      currentIndex: visible.currentIndex,
      song: visible.queue[visible.currentIndex]
   };
};


const nextSongService = async (userId) => {

   const queueDoc = await QueueModel.findOne({ user: userId });
   const visible = queueDoc && await getVisibleQueue(queueDoc);

   if (!visible?.queue.length) {
      throw new AppError('Queue is empty', 404);
   }

   const { queue, places } = visible;
   let { currentIndex } = visible;

   // repeat one
   if (queueDoc.repeatMode === 'one') {
      return {
         currentIndex,
         message: 'Repeating current song'
      };
   }

   // shuffle
   if (queueDoc.isShuffle) {
      let randomIndex;

      do {
         randomIndex = Math.floor(Math.random() * queue.length);
      } while (
         randomIndex === currentIndex &&
         queue.length > 1
      );

      currentIndex = randomIndex;
   }

   // normal next
   else if (currentIndex < queue.length - 1) {
      currentIndex++;
   }

   // repeat all
   else if (queueDoc.repeatMode === 'all') {
      currentIndex = 0;
   }

   queueDoc.currentIndex = places[currentIndex];
   await queueDoc.save();

   return {
      currentIndex,
      song: queue[currentIndex]
   };
};


/**
 * =========================
 * ⏮ PREVIOUS SONG (FIXED)
 * =========================
 */
const prevSongService = async (userId) => {

   const queueDoc = await QueueModel.findOne({ user: userId });
   const visible = queueDoc && await getVisibleQueue(queueDoc);

   if (!visible?.queue.length) {
      throw new AppError('Queue is empty', 404);
   }

   const { queue, places } = visible;
   let { currentIndex } = visible;

   if (queueDoc.repeatMode === 'one') {
      return {
         currentIndex,
         message: 'Repeating current song'
      };
   }

   if (currentIndex > 0) {
      currentIndex--;
      queueDoc.currentIndex = places[currentIndex];
      await queueDoc.save();
   }

   return {
      currentIndex,
      song: queue[currentIndex]
   };
};


/**
 * =========================
 * 📜 ALL SONGS
 * =========================
 */
const allSongsService = async (userId) => {

   const queueDoc = await QueueModel.findOne({ user: userId });

   return queueDoc ? (await getVisibleQueue(queueDoc)).queue : [];
};
/**
 * =========================
 * ❌ CLEAR QUEUE (SAFE RESET)
 * =========================
 */
const clearQueueService = async (userId) => {

   const queueDoc = await QueueModel.findOne({ user: userId });

   if (!queueDoc) {
      throw new AppError('Queue not found', 404);
   }

   queueDoc.queue = [];
   queueDoc.currentIndex = 0;
   queueDoc.isShuffle = false;
   queueDoc.repeatMode = 'off';

   await queueDoc.save();

   return {
      message: 'Queue cleared successfully'
   };
};


/**
 * =========================
 * 🔀 SHUFFLE
 * =========================
 */
/**
 * =========================
 * 🔀 SHUFFLE
 * =========================
 */
const toggleShuffleService = async ({ userId, shuffle }) => {

   if (typeof shuffle !== 'boolean') {
      throw new AppError('shuffle must be boolean', 400);
   }

   const queueDoc = await QueueModel.findOneAndUpdate(
      { user: userId },
      { isShuffle: shuffle },
      {
         returnDocument: 'after'
      }
   );

   if (!queueDoc) {
      throw new AppError('Queue not found', 404);
   }

   return queueDoc.isShuffle;
};


/**
 * =========================
 * 🔁 REPEAT
 * =========================
 */
const toggleRepeatService = async ({ userId, repeatMode }) => {

   const allowed = ['off', 'one', 'all'];

   if (!allowed.includes(repeatMode)) {
      throw new AppError('Invalid repeat mode', 400);
   }

   const queueDoc = await QueueModel.findOneAndUpdate(
      { user: userId },
      { repeatMode },
      {
         returnDocument: 'after'
      }
   );

   if (!queueDoc) {
      throw new AppError('Queue not found', 404);
   }

   return queueDoc.repeatMode;
};

const setQueueService = async ({ userId, queue, currentIndex = 0 }) => {
   if (!Array.isArray(queue) || queue.length === 0) {
      throw new AppError('Queue must be a non-empty array', 400);
   }

   if (!queue.every((songId) => mongoose.Types.ObjectId.isValid(songId))) {
      throw new AppError('Queue items must be valid song IDs', 400);
   }

   const ids = queue.map((songId) => new mongoose.Types.ObjectId(songId));
   const [existingCount, visible] = await Promise.all([
      MusicModel.countDocuments({ _id: { $in: ids } }),
      // One song that has become private must not block all the others.
      getVisibleQueue({ user: userId, queue: ids, currentIndex })
   ]);
   if (existingCount !== ids.length || !visible.queue.length) {
      throw new AppError('One or more songs were not found', 404);
   }

   const visibleIds = visible.queue.map((song) => song._id);
   let queueDoc = await QueueModel.findOne({ user: userId });

   if (!queueDoc) {
      queueDoc = await QueueModel.create({
         user: userId,
         queue: visibleIds,
         currentIndex: visible.currentIndex,
         isShuffle: false,
         repeatMode: 'off'
      });
   } else {
      queueDoc.queue = visibleIds;
      queueDoc.currentIndex = visible.currentIndex;
      await queueDoc.save();
   }

   return visible;
};

module.exports = {
   addToQueueService,
   getCurrentSongService,
   nextSongService,
   prevSongService,
   allSongsService,
   clearQueueService,
   toggleShuffleService,
   toggleRepeatService,
   setQueueService
};