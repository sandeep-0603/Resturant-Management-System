// server/routes/staff.routes.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/staff.controller');
const { protect, requireOwner, requireStaff } = require('../middleware/auth.middleware');
const orderCtrl = require('../controllers/order.controller');

router.get('/orders', protect, requireStaff, orderCtrl.listStaffOrders);

router.patch('/orders/:orderId/items/:itemId/status',
  protect,
  requireStaff,
  orderCtrl.updateStaffItemStatus
);

// All routes require an authenticated owner
router.use(protect, requireOwner);

router.post('/',        ctrl.createStaff);
router.get('/',         ctrl.listStaff);
router.get('/:id',      ctrl.getStaff);
router.patch('/:id',    ctrl.updateStaff);
router.delete('/:id',   ctrl.deactivateStaff); // soft delete

module.exports = router;
