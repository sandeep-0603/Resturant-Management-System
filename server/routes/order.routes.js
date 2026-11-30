const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/order.controller');
const { protect, requireOwner, requireStaff } = require('../middleware/auth.middleware');

router.get('/', protect, requireOwner, ctrl.listOwnerOrders);
router.get('/history', protect, requireOwner, ctrl.listOwnerOrders);
router.get('/:orderId', protect, requireOwner, ctrl.getOwnerOrder);
router.patch('/:orderId/status', protect, requireOwner, ctrl.updateOwnerOrderStatus);
router.patch('/:orderId/items/:itemId/status', protect, requireStaff, ctrl.updateStaffItemStatus);

module.exports = router;
