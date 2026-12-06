const mongoose = require('mongoose');

const SalaryPaymentSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    paidAt: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { _id: true }
);

const StaffSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    staffId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    designation: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'Staff',
    },
    joiningDate: {
      type: Date,
      default: Date.now,
    },
    salary: {
      type: Number,
      min: 0,
      default: 0,
    },
    salaryDay: {
      type: Number,
      min: 1,
      max: 28,
      default: 1,
    },
    salaryStatus: {
      type: String,
      enum: ['paid', 'pending'],
      default: 'pending',
    },
    lastSalaryPaidDate: {
      type: Date,
      default: null,
    },
    salaryHistory: {
      type: [SalaryPaymentSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

StaffSchema.index({ restaurant: 1, staffId: 1 }, { unique: true });

module.exports = mongoose.model('Staff', StaffSchema);
