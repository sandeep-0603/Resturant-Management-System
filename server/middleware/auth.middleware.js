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

/**
 * Allows any authenticated user (owner or any staff role).
 * Restaurant data isolation MUST be enforced in the controller
 * by comparing req.user.restaurantId against the resource's restaurant field.
 */
function requireStaff(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.user.role === 'owner') {
    return next();
  }
  const staffRoles = ['chef', 'cook', 'waiter', 'cashier', 'bartender', 'host', 'delivery', 'cleaner'];
  if (!staffRoles.includes(req.user.role)) {
    return res.status(403).json({ error: 'Staff role required.' });
  }
  if (!req.user.restaurantId || !req.user.department) {
    return res.status(401).json({ error: 'Invalid staff authentication claims.' });
  }
  next();
}

module.exports = { protect, requireOwner, requireStaff };
