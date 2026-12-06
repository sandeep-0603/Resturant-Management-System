// server/controllers/staff.controller.js
/**
 * Staff CRUD — all operations are owner-only and restaurant-scoped.
 *
 * Isolation rule: every query filters by `restaurant: req.user.id` so an
 * owner can never read or mutate another restaurant's staff records.
 */

const crypto = require('crypto');
const User = require('../models/User');
const { hashPassword } = require('../utils/auth');

const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

const DEFAULT_PERMISSIONS = {
  chef: ['order:view_department', 'order:accept', 'order:preparing', 'order:ready'],
  cook: ['order:view_department', 'order:accept', 'order:preparing', 'order:ready'],
  waiter: ['order:view_department', 'order:served'],
  host: ['order:view_department', 'order:served', 'table:manage'],
  cashier: ['order:view_department', 'order:paid', 'billing:view'],
  bartender: ['order:view_department', 'order:accept', 'order:preparing', 'order:ready'],
  delivery: ['order:view_department', 'order:delivered'],
  cleaner: ['order:view_department'],
};

// ── Create staff ──────────────────────────────────────────────────────────────
async function createStaff(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId || req.user.id;
    const { name, phone, email, password, role, department, staffId, age, joiningDate, salary, salaryDay } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: 'name and phone are required.' });
    }
    if (password && !PASSWORD_RE.test(password)) {
      return res.status(400).json({ error: 'Password must be 8+ chars with upper, lower and digit.' });
    }

    const duplicatePhone = await User.findOne({ restaurant: restaurantId, phone, status: 'active' });
    if (duplicatePhone) {
      return res.status(409).json({ error: 'Phone number already in use.' });
    }
    if (staffId) {
      const duplicateStaffId = await User.findOne({ restaurant: restaurantId, staffId });
      if (duplicateStaffId) {
        return res.status(409).json({ error: 'Staff ID already in use.' });
      }
    }

    const rawSecret = password || crypto.randomBytes(16).toString('hex');
    const passwordHash = await hashPassword(rawSecret);
    const staff = await User.create({
      restaurant: restaurantId,
      name, phone, email, role, department,
      staffId, age, joiningDate, salary, salaryDay,
      passwordHash,
      permissions: req.body.permissions
        ? req.body.permissions
        : (DEFAULT_PERMISSIONS[role] || ['order:view_department']),
    });

    // Never return passwordHash
    const out = staff.toObject();
    delete out.passwordHash;
    return res.status(201).json({ staff: out });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Phone number or staffId already in use.' });
    }
    next(err);
  }
}

// ── List all staff for this restaurant ────────────────────────────────────────
async function listStaff(req, res, next) {
  try {
    const staff = await User.find({
      restaurant: req.user.restaurantId || req.user.id,
    }).select('-passwordHash').lean();
    return res.json({ staff });
  } catch (err) {
    next(err);
  }
}

// ── Get one staff member ──────────────────────────────────────────────────────
async function getStaff(req, res, next) {
  try {
    const staff = await User.findOne({
      _id: req.params.id,
      restaurant: req.user.restaurantId || req.user.id,
    })
      .select('-passwordHash').lean();
    if (!staff) return res.status(404).json({ error: 'Staff member not found.' });
    return res.json({ staff });
  } catch (err) {
    next(err);
  }
}

// ── Update staff member ───────────────────────────────────────────────────────
async function updateStaff(req, res, next) {
  try {
    // Never allow caller to change restaurant or passwordHash via this endpoint
    const { passwordHash: _ph, restaurant: _r, ...safeUpdates } = req.body;

    // If password is being reset, hash it
    if (safeUpdates.password) {
      if (!PASSWORD_RE.test(safeUpdates.password)) {
        return res.status(400).json({ error: 'Password must be 8+ chars with upper, lower and digit.' });
      }
      safeUpdates.passwordHash = await hashPassword(safeUpdates.password);
      delete safeUpdates.password;
    }

    const staff = await User.findOneAndUpdate(
      { _id: req.params.id, restaurant: req.user.restaurantId || req.user.id },
      { $set: safeUpdates },
      { new: true, runValidators: true }
    ).select('-passwordHash');

    if (!staff) return res.status(404).json({ error: 'Staff member not found.' });
    return res.json({ staff });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Phone or staffId already in use.' });
    next(err);
  }
}

// ── Deactivate (soft delete) ──────────────────────────────────────────────────
async function deactivateStaff(req, res, next) {
  try {
    const staff = await User.findOneAndUpdate(
      { _id: req.params.id, restaurant: req.user.restaurantId || req.user.id },
      { $set: { status: 'inactive' } },
      { new: true }
    ).select('-passwordHash');
    if (!staff) return res.status(404).json({ error: 'Staff member not found.' });
    return res.json({ message: 'Staff member deactivated.', staff });
  } catch (err) {
    next(err);
  }
}

module.exports = { createStaff, listStaff, getStaff, updateStaff, deactivateStaff };
