const AppError = require('../utils/appError');

/**
 * The demo shows every feature. But a demo account is made without an email
 * address and is gone after a few days, so it may not do what reaches somebody
 * else: customers at Stripe, requests to the admin. It also gets no password,
 * because nobody can log in to it.
 */
const blockDemo = (req, res, next) => {
   if (!req.user.isDemo) return next();

   return next(new AppError(
      'This is not possible in the demo. Create a free account to try it.',
      403,
      { code: 'DEMO_NOT_ALLOWED' }
   ));
};

/**
 * Anybody can start the demo and upload anything, so only the visitor gets to
 * see the songs, albums and playlists of a demo account. Goes behind multer,
 * which reads the form.
 */
const keepDemoPrivate = (req, res, next) => {
   if (req.user.isDemo) req.body = { ...req.body, visibility: 'private', isPublic: false };
   next();
};

module.exports = { blockDemo, keepDemoPrivate };
