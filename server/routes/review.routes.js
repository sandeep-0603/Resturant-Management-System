// server/routes/review.routes.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/review.controller');
const { protect, requireOwner } = require('../middleware/auth.middleware');

// Owner-only: list reviews, moderate
router.get('/',          protect, requireOwner, ctrl.listReviews);
router.patch('/:id/status', protect, requireOwner, ctrl.moderateReview);

module.exports = router;
