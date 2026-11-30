// server/controllers/table.controller.js
/**
 * Table management — owner only.
 * QR tokens are stable UUIDs embedded in table QR codes.
 * Regenerating a token invalidates all previously printed QR codes for that table.
 */

const crypto  = require('crypto');
const Table   = require('../models/Table');

// ── List tables ───────────────────────────────────────────────────────────────
async function listTables(req, res, next) {
  try {
    const tables = await Table.find({
      restaurant: req.user.restaurantId || req.user.id,
    }).sort({ tableNumber: 1 }).lean();
    return res.json({ tables });
  } catch (err) {
    next(err);
  }
}

// ── Create table ──────────────────────────────────────────────────────────────
async function createTable(req, res, next) {
  try {
    const { tableNumber, capacity, section } = req.body;
    if (!tableNumber) return res.status(400).json({ error: 'tableNumber is required.' });

    const qrToken = crypto.randomUUID(); // stable identifier for QR code
    const table = await Table.create({
      restaurant: req.user.restaurantId || req.user.id,
      tableNumber, capacity, section, qrToken,
    });
    return res.status(201).json({ table });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Table number already exists for this restaurant.' });
    }
    next(err);
  }
}

// ── Get single table ──────────────────────────────────────────────────────────
async function getTable(req, res, next) {
  try {
    const table = await Table.findOne({
      _id: req.params.id,
      restaurant: req.user.restaurantId || req.user.id,
    }).lean();
    if (!table) return res.status(404).json({ error: 'Table not found.' });
    return res.json({ table });
  } catch (err) {
    next(err);
  }
}

// ── Update table ──────────────────────────────────────────────────────────────
async function updateTable(req, res, next) {
  try {
    const { restaurant: _r, qrToken: _q, ...updates } = req.body; // protect qrToken & restaurant
    const table = await Table.findOneAndUpdate(
      { _id: req.params.id, restaurant: req.user.restaurantId || req.user.id },
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!table) return res.status(404).json({ error: 'Table not found.' });
    return res.json({ table });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Table number already in use.' });
    }
    next(err);
  }
}

// ── Deactivate table (soft delete) ────────────────────────────────────────────
async function deactivateTable(req, res, next) {
  try {
    const table = await Table.findOneAndUpdate(
      { _id: req.params.id, restaurant: req.user.restaurantId || req.user.id },
      { $set: { status: 'inactive' } },
      { new: true }
    );
    if (!table) return res.status(404).json({ error: 'Table not found.' });
    return res.json({ message: 'Table deactivated.', table });
  } catch (err) {
    next(err);
  }
}

// ── Regenerate QR token ───────────────────────────────────────────────────────
async function regenerateQR(req, res, next) {
  try {
    const newToken = crypto.randomUUID();
    const table = await Table.findOneAndUpdate(
      { _id: req.params.id, restaurant: req.user.restaurantId || req.user.id },
      { $set: { qrToken: newToken } },
      { new: true }
    );
    if (!table) return res.status(404).json({ error: 'Table not found.' });
    return res.json({
      message: 'QR token regenerated. Previously printed QR codes for this table are now invalid.',
      qrToken: table.qrToken,
      tableNumber: table.tableNumber,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { listTables, createTable, getTable, updateTable, deactivateTable, regenerateQR };
