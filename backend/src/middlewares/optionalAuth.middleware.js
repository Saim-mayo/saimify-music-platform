const authMiddleware = require('./auth.middleware');

/**
 * For public routes that show more to a signed-in user.
 *
 * Without a token the request goes on as a guest. A token that is sent has to
 * be valid, so the front end renews an expired session in the usual way.
 */
const optionalAuth = (req, res, next) => {

   const hasToken = Boolean(
      req.cookies?.accessToken ||
      req.headers.authorization?.startsWith('Bearer ')
   );

   return hasToken ? authMiddleware(req, res, next) : next();
};

module.exports = optionalAuth;
