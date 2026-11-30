/**
 * models/Review.js
 * Customer review/feedback for a restaurant visit.
 */

const mongoose = require('mongoose');

const ReviewSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Restaurant',
      required: true,
      index: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
    },
    customerName: { type: String, default: 'Anonymous' },
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Minimum rating is 1'],
      max: [5, 'Maximum rating is 5'],
    },
    comment: { type: String, default: '', maxlength: 1000 },
    // Optional per-category sub-ratings
    foodRating:     { type: Number, min: 1, max: 5 },
    serviceRating:  { type: Number, min: 1, max: 5 },
    ambienceRating: { type: Number, min: 1, max: 5 },
    // Status lets the owner moderate reviews (hidden = soft-delete)
    status: {
      type: String,
      enum: ['visible', 'hidden'],
      default: 'visible',
    },
  },
  { timestamps: true }
);

ReviewSchema.index({ restaurant: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Review', ReviewSchema);
