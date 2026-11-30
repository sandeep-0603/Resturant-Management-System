// server/controllers/review.controller.js
/**
 * Phase 5 — Review submission, listing, and moderation.
 *
 * Public:  POST /api/restaurants/:restaurantId/reviews  (customer submits)
 * Owner:   GET  /api/reviews            (list own restaurant reviews)
 *          PATCH /api/reviews/:id/status (hide / show a review)
 */

const mongoose = require('mongoose');
const Review   = require('../models/Review');
const Order    = require('../models/Order');

// ── Public: submit a review ──────────────────────────────────────────────────
async function submitReview(req, res, next) {
  try {
    const restaurantId = req.params.restaurantId;
    if (!restaurantId || !mongoose.isValidObjectId(restaurantId)) {
      return res.status(400).json({ error: 'Valid restaurantId is required.' });
    }

    const { rating, comment, customerName, orderId, foodRating, serviceRating, ambienceRating } = req.body;

    if (rating === undefined || rating === null) {
      return res.status(400).json({ error: 'Rating is required.' });
    }
    const numRating = Number(rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      return res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
    }

    // Optional: validate orderId belongs to this restaurant
    let orderRef = null;
    if (orderId) {
      if (!mongoose.isValidObjectId(orderId)) {
        return res.status(400).json({ error: 'Invalid orderId.' });
      }
      const order = await Order.findOne({ _id: orderId, restaurant: restaurantId }).lean();
      if (!order) {
        return res.status(404).json({ error: 'Order not found for this restaurant.' });
      }
      orderRef = order._id;
    }

    const reviewData = {
      restaurant: restaurantId,
      rating: numRating,
      comment: String(comment || '').trim().slice(0, 1000),
      customerName: String(customerName || 'Anonymous').trim().slice(0, 100),
    };
    if (orderRef) reviewData.order = orderRef;

    // Optional sub-ratings
    if (foodRating !== undefined) {
      const n = Number(foodRating);
      if (Number.isInteger(n) && n >= 1 && n <= 5) reviewData.foodRating = n;
    }
    if (serviceRating !== undefined) {
      const n = Number(serviceRating);
      if (Number.isInteger(n) && n >= 1 && n <= 5) reviewData.serviceRating = n;
    }
    if (ambienceRating !== undefined) {
      const n = Number(ambienceRating);
      if (Number.isInteger(n) && n >= 1 && n <= 5) reviewData.ambienceRating = n;
    }

    const review = await Review.create(reviewData);
    return res.status(201).json({ review });
  } catch (err) {
    next(err);
  }
}

// ── Owner: list reviews ──────────────────────────────────────────────────────
async function listReviews(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId || req.user.id;
    const filter = { restaurant: restaurantId };

    // Optional status filter (visible | hidden)
    if (req.query.status && ['visible', 'hidden'].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const page  = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip  = (page - 1) * limit;

    const [reviews, total] = await Promise.all([
      Review.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Review.countDocuments(filter),
    ]);

    // Compute aggregate stats
    const allVisible = await Review.find({ restaurant: restaurantId, status: 'visible' }).lean();
    const count = allVisible.length;
    const avgRating = count > 0
      ? Math.round((allVisible.reduce((sum, r) => sum + r.rating, 0) / count) * 10) / 10
      : 0;

    return res.json({
      reviews,
      total,
      page,
      limit,
      averageRating: avgRating,
      totalVisible: count,
    });
  } catch (err) {
    next(err);
  }
}

// ── Owner: moderate a review (hide / show) ───────────────────────────────────
async function moderateReview(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId || req.user.id;
    const { status } = req.body;

    if (!status || !['visible', 'hidden'].includes(status)) {
      return res.status(400).json({ error: 'Status must be "visible" or "hidden".' });
    }

    const review = await Review.findOneAndUpdate(
      { _id: req.params.id, restaurant: restaurantId },
      { $set: { status } },
      { new: true }
    );
    if (!review) {
      return res.status(404).json({ error: 'Review not found.' });
    }
    return res.json({ review });
  } catch (err) {
    next(err);
  }
}

// ── Public: list visible reviews for a restaurant ────────────────────────────
async function listPublicReviews(req, res, next) {
  try {
    const restaurantId = req.params.restaurantId;
    if (!restaurantId || !mongoose.isValidObjectId(restaurantId)) {
      return res.status(400).json({ error: 'Valid restaurantId is required.' });
    }

    const page  = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip  = (page - 1) * limit;
    const filter = { restaurant: restaurantId, status: 'visible' };

    const [reviews, total] = await Promise.all([
      Review.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Review.countDocuments(filter),
    ]);

    const avgRating = total > 0
      ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) /
          (reviews.length || 1)) * 10) / 10
      : 0;

    // For accurate avg, compute from all visible reviews (not just current page)
    let overallAvg = avgRating;
    if (total > limit) {
      const agg = await Review.aggregate([
        { $match: { restaurant: new mongoose.Types.ObjectId(restaurantId), status: 'visible' } },
        { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]);
      if (agg.length > 0) {
        overallAvg = Math.round(agg[0].avg * 10) / 10;
      }
    }

    return res.json({
      reviews,
      total,
      page,
      limit,
      averageRating: overallAvg,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  submitReview,
  listReviews,
  moderateReview,
  listPublicReviews,
};
