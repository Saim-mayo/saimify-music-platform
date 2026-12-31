const positiveNumber = (value, fallback) => {
   const parsed = Number(value);
   return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const durationMs = (envName, fallbackMinutes) => (
   positiveNumber(process.env[envName], fallbackMinutes) * 60 * 1000
);

const durationFromMs = (envName, fallbackMs) => positiveNumber(process.env[envName], fallbackMs);

const demoLifetimeMs = durationFromMs('DEMO_LIFETIME_MS', 7 * 24 * 60 * 60 * 1000);

const limits = Object.freeze({
   trustProxyHops: positiveNumber(process.env.TRUST_PROXY_HOPS, 1),
   jsonBodyLimit: process.env.JSON_BODY_LIMIT || '10mb',
   authCookieMaxAgeMs: durationFromMs('AUTH_COOKIE_MAX_AGE_MS', 7 * 24 * 60 * 60 * 1000),
   passwordResetTtlMs: durationFromMs('PASSWORD_RESET_TTL_MS', 15 * 60 * 1000),
   emailVerificationTtlMs: durationFromMs('EMAIL_VERIFICATION_TTL_MS', 24 * 60 * 60 * 1000),
   refreshTokenTtlMs: durationFromMs('REFRESH_TOKEN_TTL_MS', 30 * 24 * 60 * 60 * 1000),
   refreshReuseGraceMs: durationFromMs('REFRESH_TOKEN_REUSE_GRACE_MS', 10 * 1000),
   demoLifetimeMs,
   demoMaxAccounts: positiveNumber(process.env.DEMO_MAX_ACCOUNTS, 500),
   global: {
      windowMs: durationMs('GLOBAL_RATE_LIMIT_WINDOW_MINUTES', 15),
      max: positiveNumber(process.env.GLOBAL_RATE_LIMIT_MAX, 1000),
   },
   auth: {
      windowMs: durationMs('AUTH_RATE_LIMIT_WINDOW_MINUTES', 15),
      max: positiveNumber(process.env.AUTH_RATE_LIMIT_MAX, 20),
   },
   // Every start of the demo makes a new account.
   demo: {
      windowMs: durationMs('DEMO_RATE_LIMIT_WINDOW_MINUTES', 15),
      max: positiveNumber(process.env.DEMO_RATE_LIMIT_MAX, 10),
   },
   // The files of one demo account, not the requests.
   demoUpload: {
      windowMs: demoLifetimeMs,
      max: positiveNumber(process.env.DEMO_UPLOAD_MAX, 12),
   },
   // The files of all demo accounts together.
   demoUploadTotal: {
      windowMs: durationMs('DEMO_UPLOAD_TOTAL_WINDOW_MINUTES', 24 * 60),
      max: positiveNumber(process.env.DEMO_UPLOAD_TOTAL_MAX, 100),
   },
   refresh: {
      windowMs: durationMs('REFRESH_RATE_LIMIT_WINDOW_MINUTES', 5),
      max: positiveNumber(process.env.REFRESH_RATE_LIMIT_MAX, 20),
   },
   search: {
      windowMs: durationMs('SEARCH_RATE_LIMIT_WINDOW_MINUTES', 1),
      max: positiveNumber(process.env.SEARCH_RATE_LIMIT_MAX, 60),
   },
   stream: {
      windowMs: durationMs('STREAM_RATE_LIMIT_WINDOW_MINUTES', 1),
      max: positiveNumber(process.env.STREAM_RATE_LIMIT_MAX, 150),
   },
   upload: {
      windowMs: durationMs('UPLOAD_RATE_LIMIT_WINDOW_MINUTES', 60),
      max: positiveNumber(process.env.UPLOAD_RATE_LIMIT_MAX, 25),
   },
   payment: {
      windowMs: durationMs('PAYMENT_RATE_LIMIT_WINDOW_MINUTES', 10),
      max: positiveNumber(process.env.PAYMENT_RATE_LIMIT_MAX, 15),
   },
   admin: {
      windowMs: durationMs('ADMIN_RATE_LIMIT_WINDOW_MINUTES', 5),
      max: positiveNumber(process.env.ADMIN_RATE_LIMIT_MAX, 100),
   },
});

module.exports = limits;
