const crypto = require('crypto');

const INSECURE_DEFAULT_PASSWORDS = new Set(['flame_password', 'change_me']);
const DEFAULT_MAX_DURATION_SECONDS = 30 * 24 * 60 * 60; // 30 days

const UNIT_SECONDS = {
  s: 1,
  m: 60,
  h: 60 * 60,
  d: 24 * 60 * 60,
  w: 7 * 24 * 60 * 60,
  y: 365 * 24 * 60 * 60,
};

const validatePasswordConfig = (password = process.env.PASSWORD) => {
  if (typeof password !== 'string' || password.trim().length === 0) {
    return {
      valid: false,
      reason: 'PASSWORD environment variable must be set and non-empty.',
    };
  }

  if (INSECURE_DEFAULT_PASSWORDS.has(password.trim())) {
    return {
      valid: false,
      reason: `PASSWORD cannot use an insecure stock default ("${password.trim()}").`,
    };
  }

  return { valid: true };
};

const assertValidPasswordConfig = (password = process.env.PASSWORD) => {
  const check = validatePasswordConfig(password);

  if (!check.valid) {
    throw new Error(check.reason);
  }
};

const verifyPassword = (candidate, expected = process.env.PASSWORD) => {
  if (typeof candidate !== 'string' || typeof expected !== 'string' || !expected) {
    return false;
  }

  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();

  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
};

const getJwtSigningKey = () => {
  if (!process.env.SECRET || !process.env.PASSWORD) {
    throw new Error('JWT secret or PASSWORD is not initialized.');
  }

  // Bind signing key to both SECRET and PASSWORD so rotating PASSWORD revokes prior tokens.
  return crypto
    .createHmac('sha256', String(process.env.SECRET))
    .update(String(process.env.PASSWORD))
    .digest('hex');
};

const getMaxDurationSeconds = () => {
  const raw = process.env.AUTH_MAX_DURATION_SECONDS;

  if (raw !== undefined && raw !== '') {
    const parsed = Number(raw);

    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return DEFAULT_MAX_DURATION_SECONDS;
};

const parseTokenDurationSeconds = (duration) => {
  const maxSeconds = getMaxDurationSeconds();
  let seconds = NaN;

  if (typeof duration === 'number' && Number.isFinite(duration)) {
    seconds = Math.floor(duration);

    if (seconds !== duration) {
      return null;
    }
  } else if (typeof duration === 'string') {
    const match = duration.trim().match(/^(\d+)\s*([smhdwy])?$/i);

    if (!match) {
      return null;
    }

    const amount = Number(match[1]);
    const unit = (match[2] || 's').toLowerCase();
    seconds = amount * UNIT_SECONDS[unit];
  } else {
    return null;
  }

  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > maxSeconds) {
    return null;
  }

  return seconds;
};

const resolveBoolean = (value, fallback) => {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    return value !== 0;
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();

    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    if (normalized === 'false' || normalized === '0') {
      return false;
    }
  }

  return fallback;
};

module.exports = {
  REDACTED_SECRET_MASK: '********',
  DEFAULT_MAX_DURATION_SECONDS,
  validatePasswordConfig,
  assertValidPasswordConfig,
  verifyPassword,
  getJwtSigningKey,
  parseTokenDurationSeconds,
  resolveBoolean,
};
