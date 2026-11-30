/**
 * models/Table.js
 * Physical tables in the restaurant, identified by QR code.
 */

const mongoose = require('mongoose');

const TableSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    tableNumber: {
      type: Number,
      required: [true, 'Table number is required'],
      min: 1,
    },
    capacity: { type: Number, default: 4, min: 1 },
    section: { type: String, default: 'main' }, // e.g. 'main', 'terrace', 'bar'
    status: {
      type: String,
      enum: ['available', 'occupied', 'reserved', 'inactive'],
      default: 'available',
    },
    // The QR token is a stable unique string embedded in each table's QR code.
    // Customers scan it to open the menu pre-loaded with their table context.
    qrToken: {
      type: String,
      unique: true,
      sparse: true,
    },
    currentOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
  },
  { timestamps: true }
);

// Ensure tableNumber is unique within a restaurant
TableSchema.index({ restaurant: 1, tableNumber: 1 }, { unique: true });

module.exports = mongoose.model('Table', TableSchema);
