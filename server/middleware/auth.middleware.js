// server/middleware/auth.middleware.js
/**
 * Authentication & authorisation middleware.
 *
 * protect      – verifies the JWT and attaches req.user = { id, role, iat, exp }
 * requireOwner – only allows requests where req.user.role === 'owner'
 *
 * Usage:
 *   router.get('/admin', protect, requireOwner, adminController.something);
 */

const { verifyToken } = require('../utils/auth');

/**
 * Verifies the Bearer JWT in the Authorization header.
 * On success, sets req.user and calls next().
 * On failure, responds with 401.
 */
function protect(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided.' });
  }
  const token = authHeader.split(' ')[1];
  try {
    req.user = verifyToken(token); // { id, role, iat, exp }
    if (req.user.role === 'owner') {
      req.user.restaurantId = req.user.id;
    }
    if (!req.user.role || (req.user.role !== 'owner' && !req.user.restaurantId)) {
      return res.status(401).json({ error: 'Invalid authentication claims.' });
    }
    if (req.user.role === 'owner' && !req.user.restaurantId) {
      return res.status(401).json({ error: 'Invalid authentication claims.' });
    }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

/**
 * Role guard – must be used AFTER protect().
 * Allows only users with role === 'owner'.
 * Staff endpoints will get their own role guards in later phases.
 */
function requireOwner(req, res, next) {
  if (!req.user || req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Access denied. Owner role required.' });
  }
  next();
}

module.exports = { protect, requireOwner };
