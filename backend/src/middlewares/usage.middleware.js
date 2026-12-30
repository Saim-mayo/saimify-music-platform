const AppError = require('../utils/appError');
const userModel = require('../models/user.model');
const { getPlanFeatures } = require('../utils/accessControl');

const getToday = () => new Date().toISOString().split('T')[0];

/**
 * Adds the song to the list of today, but only if there is room for it.
 * Check and change are one step in the database, so ten requests at the same
 * moment cannot get past the limit. Returns null when the limit is reached.
 */
const addSongOfToday = (userId, songId, limit) => {
   const today = getToday();
   const songsSoFar = {
      $cond: [
         { $eq: ['$dailyUsage.date', today] },
         { $ifNull: ['$dailyUsage.songs', []] },
         []
      ]
   };

   return userModel.findOneAndUpdate(
      {
         _id: userId,
         $or: [
            { 'dailyUsage.date': { $ne: today } },
            { 'dailyUsage.songs': songId },
            { 'dailyUsage.plays': { $lt: limit } }
         ]
      },
      [
         { $set: { dailyUsage: { date: today, songs: { $setUnion: [songsSoFar, [songId]] } } } },
         { $set: { 'dailyUsage.plays': { $size: '$dailyUsage.songs' } } }
      ],
      { new: true, updatePipeline: true }
   );
};

const hasRoomForSong = ({ dailyUsage }, songId, limit) => {
   if (dailyUsage?.date !== getToday()) return true;

   return dailyUsage.plays < limit
      || (dailyUsage.songs || []).some((id) => String(id) === String(songId));
};

/**
 * A plan can have a limit of different songs per day. The song counts, not
 * the request: a browser asks more than once for the same song, and what it
 * writes into a header like Range can be faked.
 *
 * req.isStreamAuthorization: only ask if the song may be played.
 */
const checkDailyLimit = async (req, res, next) => {
   try {
      const { dailyPlayLimit } = getPlanFeatures(req.userDoc);
      if (dailyPlayLimit === null || dailyPlayLimit === undefined) return next();

      const songId = req.song._id;
      const allowed = req.isStreamAuthorization
         ? hasRoomForSong(req.userDoc, songId, dailyPlayLimit)
         : await addSongOfToday(req.userDoc._id, songId, dailyPlayLimit);

      if (!allowed) {
         return next(new AppError(
            `Daily limit reached: your plan includes ${dailyPlayLimit} songs a day. Songs you already played today still work.`,
            403
         ));
      }

      return next();
   } catch (error) {
      return next(error);
   }
};

module.exports = {
   checkDailyLimit
};
