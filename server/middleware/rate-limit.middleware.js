// server/middleware/rate-limit.middleware.js
/**
 * Lightweight in-memory sliding/fixed-window rate limiter.
 * Skipped in NODE_ENV === 'test' unless 'x-test-rate-limit: 1' header is sent.
 */

function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 300, message = 'Too many requests. Please try again later.' } = {}) {
  const hits = new Map();

  // Periodic cleanup of expired entries
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, Math.min(windowMs, 60 * 1000));
  if (cleanup.unref) cleanup.unref();

  return function rateLimitMiddleware(req, res, next) {
    if (process.env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== '1') {
      return next();
    }

    const key = req.ip || req.connection?.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));

    if (entry.count > max) {
      return res.status(429).json({ error: message });
    }
    return next();
  };
}

const apiLimiter  = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 300 });
const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30, message: 'Too many authentication attempts. Please try again later.' });

module.exports = { createRateLimiter, apiLimiter, authLimiter };
