const rateLimit = require("express-rate-limit");
const env = require('../config/env');
const limits = require('../config/limits');
const AppError = require('../utils/appError');
const SharedRateLimitStore = require('../utils/sharedRateLimitStore');
// Jest sets NODE_ENV=test (see package.json "test" script). Rate limiting
// is irrelevant to what the test suite verifies, and worse, actively breaks
// it: every limiter shares one 20-req/15-min bucket, so a full run of
// auth.test.js alone issues 20+ requests against authLimiter-protected
// routes and starts failing later tests with 429s instead of the status
// codes they're actually asserting on. Skip limiting entirely in tests.
// For local development, also skip the limiters so manual UI testing isn't
// blocked by temporary throttling while the app is being exercised.
const IS_TEST = env.NODE_ENV === "test";
const IS_DEVELOPMENT = env.NODE_ENV === "development";
const SHOULD_SKIP_RATE_LIMITS = IS_TEST || IS_DEVELOPMENT;
const shouldSkipRateLimit = () => SHOULD_SKIP_RATE_LIMITS;

const authLimiter = rateLimit({
    ...limits.auth,
    store: new SharedRateLimitStore('auth'),
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    message: { success: false, message: "Too many authentication attempts. Try again in 15 minutes." }
});

const demoLimiter = rateLimit({
    ...limits.demo,
    store: new SharedRateLimitStore('demo'),
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    message: { success: false, message: "You started the demo too often. Try again in 15 minutes." }
});

const refreshLimiter = rateLimit({
    ...limits.refresh,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    message: { success: false, message: "Too many refresh requests." }
});

const searchLimiter = rateLimit({
    ...limits.search,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    message: { success: false, message: "Search limit exceeded." }
});

const streamLimiter = rateLimit({
    ...limits.stream,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    message: { success: false, message: "Streaming rate exceeded." }
});

const uploadLimiter = rateLimit({
    ...limits.upload,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    message: { success: false, message: "Upload limit exceeded." }
});

const paymentLimiter = rateLimit({
    ...limits.payment,
    store: new SharedRateLimitStore('payment'),
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    message: { success: false, message: "Too many payment requests." }
});

const adminLimiter = rateLimit({
    ...limits.admin,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    message: { success: false, message: "Admin rate exceeded." }
});

const demoUploadStore = new SharedRateLimitStore('demo-upload');
demoUploadStore.init(limits.demoUpload);

// Not a rateLimit() like the others: that counts requests, and a song with a
// cover is two files. It also counts in tests and in development, because the
// key is one demo account and nobody else is slowed down.
const demoUploadLimiter = async (req, res, next) => {
    const files = req.file ? [req.file] : Object.values(req.files ?? {}).flat();
    if (!req.user.isDemo || !files.length) return next();

    const key = req.user.userId;
    const counts = await Promise.all(files.map(() => demoUploadStore.increment(key)));
    if (counts.every(({ totalHits }) => totalHits <= limits.demoUpload.max)) return next();

    // Nothing gets stored, so these files give their room back.
    await Promise.all(files.map(() => demoUploadStore.decrement(key)));
    return next(new AppError(
        `The demo has room for ${limits.demoUpload.max} files. Create a free account to upload more.`,
        429
    ));
};

module.exports = {
    authLimiter,
    demoLimiter,
    refreshLimiter,
    searchLimiter,
    streamLimiter,
    uploadLimiter,
    paymentLimiter,
    adminLimiter,
    demoUploadLimiter
};