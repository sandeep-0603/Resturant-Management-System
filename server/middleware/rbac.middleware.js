function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    next();
  };
}

function requirePermission(permission) {
  return (req, res, next) => {
    const permissions = Array.isArray(req.user && req.user.permissions)
      ? req.user.permissions
      : [];
    if (!permissions.includes(permission)) {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    next();
  };
}

module.exports = { requireRole, requirePermission };
