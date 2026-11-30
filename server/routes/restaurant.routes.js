const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/restaurant.controller');
const { protect, requireOwner } = require('../middleware/auth.middleware');
const orderCtrl = require('../controllers/order.controller');

router.get('/me', protect, requireOwner, ctrl.getMyRestaurant);
router.put('/me', protect, requireOwner, ctrl.updateMyRestaurant);
router.get('/:restaurantId', ctrl.getPublicRestaurant);
router.get('/:restaurantId/menu', ctrl.getPublicMenu);
router.get('/:restaurantId/tables', ctrl.getPublicTables);
router.post('/:restaurantId/orders', orderCtrl.createOrder);
router.get('/:restaurantId/orders/:orderId', orderCtrl.getPublicOrder);
router.post('/:restaurantId/reviews', require('../controllers/review.controller').submitReview);
router.get('/:restaurantId/reviews', require('../controllers/review.controller').listPublicReviews);

module.exports = router;
