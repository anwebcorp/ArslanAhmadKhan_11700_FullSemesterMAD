const { rateLimit } = require('express-rate-limit');

const developmentOrigins = [
  'http://localhost:8081',
  'http://127.0.0.1:8081',
  'http://localhost:19006',
  'http://127.0.0.1:19006'
];

const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS || (process.env.NODE_ENV === 'production' ? '' : developmentOrigins.join(',')))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts. Try again later.' }
});

function assertJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (
    typeof secret !== 'string' ||
    Buffer.byteLength(secret, 'utf8') < 32 ||
    /^(your_|change_|replace_|secret$)/i.test(secret)
  ) {
    throw new Error('JWT_SECRET must be a unique, randomly generated secret of at least 32 bytes.');
  }
}

module.exports = {
  allowedOrigins,
  authRateLimit,
  assertJwtSecret
};
