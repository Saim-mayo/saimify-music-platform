const AppError = require('../utils/appError');

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

const parseUrl = (url) => {
   try {
      return new URL(url);
   } catch {
      return null;
   }
};

/**
 * 🔒 CROSS-SITE REQUEST FORGERY (CSRF)
 *
 * The auth cookies are SameSite=None, so a browser sends them even when some
 * other website posts to this API. CORS only hides the answer from that
 * website, the action itself would still run (for example: resume a
 * cancelled subscription). So every request that can change something has to
 * come from one of our own pages.
 *
 * Sec-Fetch-Site is set by the browser and a website cannot change it.
 * "same-origin" is our front end behind its own /api proxy, whatever its
 * domain is. Older browsers do not send the header, for them the Origin
 * decides. Clients that are not browsers send neither of the two.
 */
const blockCrossSiteWrites = (trustedUrls) => {

   const trustedOrigins = trustedUrls
      .map((url) => parseUrl(url)?.origin)
      .filter(Boolean);

   return (req, res, next) => {

      if (SAFE_METHODS.includes(req.method)) return next();

      const origin = req.get('origin');
      const fetchSite = req.get('sec-fetch-site');

      const isOwnPage = fetchSite
         ? ['same-origin', 'none'].includes(fetchSite)
         : !origin || parseUrl(origin)?.host === req.get('host');

      if (isOwnPage || trustedOrigins.includes(origin)) return next();

      return next(new AppError('Requests from other websites are not allowed', 403));
   };
};

module.exports = blockCrossSiteWrites;
