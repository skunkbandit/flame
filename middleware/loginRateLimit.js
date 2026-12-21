const ErrorResponse = require('../utils/ErrorResponse');

const DEFAULT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_MAX_FAILURES = 5;
const MAX_TRACKED_KEYS = 2000;

const attemptsByKey = new Map();

const getWindowMs = () => {
  const parsed = Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_WINDOW_MS;
};

const getMaxFailures = () => {
  const parsed = Number(process.env.AUTH_RATE_LIMIT_MAX);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_FAILURES;
};

const getClientKey = (req) => req.ip || req.socket?.remoteAddress || 'unknown';

const pruneExpired = (now) => {
  for (const [key, entry] of attemptsByKey.entries()) {
    if (now >= entry.resetAt) {
      attemptsByKey.delete(key);
    }
  }

  while (attemptsByKey.size > MAX_TRACKED_KEYS) {
    const oldestKey = attemptsByKey.keys().next().value;
    attemptsByKey.delete(oldestKey);
  }
};

const loginRateLimit = (req, res, next) => {
  const now = Date.now();
  pruneExpired(now);

  const key = getClientKey(req);
  const maxFailures = getMaxFailures();
  const entry = attemptsByKey.get(key);

  if (entry && now < entry.resetAt && entry.failures >= maxFailures) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    return next(
      new ErrorResponse('Too many login attempts. Please try again later.', 429)
    );
  }

  next();
};

const recordLoginFailure = (req) => {
  const now = Date.now();
  const windowMs = getWindowMs();
  const key = getClientKey(req);
  const existing = attemptsByKey.get(key);

  if (!existing || now >= existing.resetAt) {
    attemptsByKey.set(key, { failures: 1, resetAt: now + windowMs });
    return;
  }

  existing.failures += 1;
};

const clearLoginFailures = (req) => {
  attemptsByKey.delete(getClientKey(req));
};

const resetAllLoginRateLimits = () => {
  attemptsByKey.clear();
};

module.exports = {
  loginRateLimit,
  recordLoginFailure,
  clearLoginFailures,
  resetAllLoginRateLimits,
};
