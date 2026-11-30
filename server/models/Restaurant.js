/**
 * models/Restaurant.js
 * Mongoose model for restaurant owners.
 * Stores authentication credentials (bcrypt hash) and basic restaurant info.
 */

const mongoose = require('mongoose');

const RestaurantSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 100,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^\S+@\S+\.\S+$/, 'Invalid email format'],
  },
  phone: {
    type: String,
    required: true,
    unique: true,
    match: [/^\d{10}$/, 'Phone must be a 10‑digit number'],
  },
  countryCode: {
    type: String,
    default: '+91',
  },
  qrBaseUrl: {
    type: String,
    default: '',
    trim: true,
  },
  settings: {
    taxRate: {
      type: Number,
      default: 5,
      min: 0,
    },
    currency: {
      type: String,
      default: 'INR',
      trim: true,
    },
  },
  passwordHash: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

RestaurantSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('Restaurant', RestaurantSchema);
