const AppError = require('../utils/appError');

/**
 * A demo account is made without an email address and is gone after a day. So
 * it may not do what stays behind or reaches somebody else: files on
 * ImageKit, customers at Stripe, requests to the admin.
 */
const blockDemo = (req, res, next) => {
   if (!req.user.isDemo) return next();

   return next(new AppError(
      'This is not possible in the demo. Create a free account to try it.',
      403,
      { code: 'DEMO_NOT_ALLOWED' }
   ));
};

// For routes that also work without a file.
const blockDemoCover = (req, res, next) => (
   req.files?.cover ? blockDemo(req, res, next) : next()
);

module.exports = { blockDemo, blockDemoCover };
