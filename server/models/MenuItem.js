/**
 * models/MenuItem.js
 * Menu item definition for a restaurant.
 */

const mongoose = require('mongoose');

const MenuItemSchema = new mongoose.Schema({
  restaurant: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Restaurant',
    required: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  description: {
    type: String,
    default: '',
  },
  price: {
    type: Number,
    required: true,
    min: 0,
  },
  category: {
    type: String,
    enum: ['Starters', 'Main Course', 'Indian Breads', 'Rice', 'Snacks', 'Desserts', 'Drinks'],
    required: true,
  },
  type: {
    type: String,
    enum: ['veg', 'nonveg'],
    default: 'veg',
  },
  image: {
    type: String, // Base64 data URL – kept for now
    default: '',
  },
  available: {
    type: Boolean,
    default: true,
  },
  sortOrder: {
    type: Number,
    default: 0,
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

MenuItemSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('MenuItem', MenuItemSchema);
