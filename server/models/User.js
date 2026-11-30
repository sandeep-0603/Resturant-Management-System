/**
 * models/User.js
 * Mongoose model for staff members created by restaurant owners.
 * NOTE: Owners themselves are stored in the Restaurant model.
 *       Staff roles NEVER include 'owner' — that cannot be assigned via a
 *       public API; only the Restaurant model carries owner credentials.
 */

const mongoose = require('mongoose');

// Valid staff roles. 'owner' is intentionally excluded to prevent
// privilege escalation through staff-creation endpoints.
const STAFF_ROLES = ['chef', 'cook', 'waiter', 'cashier', 'bartender', 'host', 'delivery', 'cleaner'];
const DEPARTMENTS = ['indian', 'chinese', 'continental', 'desserts', 'beverages', 'snacks', 'general', 'service'];

const UserSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Staff name is required'],
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email format'],
      sparse: true, // allows null; unique only when provided
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      match: [/^\d{10}$/, 'Phone must be a 10‑digit number'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false, // never returned in queries by default
    },
    role: {
      type: String,
      enum: { values: STAFF_ROLES, message: 'Invalid staff role: {VALUE}' },
      default: 'waiter',
    },
    department: {
      type: String,
      enum: { values: DEPARTMENTS, message: 'Invalid department: {VALUE}' },
      default: 'general',
    },
    staffId: {
      type: String,
      trim: true,
    },
    age: { type: Number, min: [18, 'Minimum age is 18'] },
    joiningDate: { type: Date },
    salary: { type: Number, min: [0, 'Salary cannot be negative'] },
    salaryDay: { type: Number, min: 1, max: 28, default: 1 },
    lastSalaryPaidDate: { type: Date, default: null },
    permissions: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  { timestamps: true } // auto-manages createdAt & updatedAt
);

module.exports = mongoose.model('User', UserSchema);
