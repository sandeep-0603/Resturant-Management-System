/**
 * models/Order.js
 * Represents a single customer order placed at a table.
 * Each order item maps to a MenuItem and can be routed to a staff department.
 */

const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    menuItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MenuItem',
      required: true,
    },
    name: { type: String, required: true }, // snapshot at time of order
    price: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    category: { type: String }, // snapshot – used for department routing
    specialInstructions: { type: String, default: '' },
    department: {
      type: String,
      enum: ['indian', 'chinese', 'continental', 'desserts', 'beverages', 'snacks', 'general', 'service'],
      default: 'general',
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'preparing', 'ready', 'served'],
      default: 'pending',
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    acceptedAt: { type: Date, default: null },
    preparingAt: { type: Date, default: null },
    readyAt: { type: Date, default: null },
    servedAt: { type: Date, default: null },
  },
  { _id: true }
);

const OrderSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    table: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Table',
    },
    tableNumber: { type: Number }, // denormalized for quick display
    customerName: { type: String, default: 'Guest' },
    items: { type: [orderItemSchema], required: true },
    totalAmount: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
    tax: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'preparing', 'ready', 'served', 'delivered', 'paid', 'cancelled'],
      default: 'pending',
    },
    // Department the order was routed to (set by backend based on categories)
    assignedDepartment: {
      type: String,
      enum: ['indian', 'chinese', 'continental', 'desserts', 'beverages', 'snacks', 'general', 'service'],
      default: 'general',
    },
    assignedStaff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'paid', 'refunded'],
      default: 'unpaid',
    },
    paymentMethod: {
      type: String,
      enum: ['cash', 'card', 'upi', 'other'],
    },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

OrderSchema.index({ restaurant: 1, createdAt: -1 });
OrderSchema.index({ restaurant: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Order', OrderSchema);
