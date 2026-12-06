// server/routes/staff.routes.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/staff.controller');
const { protect, requireOwner } = require('../middleware/auth.middleware');

// All routes require an authenticated owner
router.use(protect, requireOwner);

router.post('/',        ctrl.createStaff);
router.get('/',         ctrl.listStaff);
router.get('/:id',      ctrl.getStaff);
router.patch('/:id',    ctrl.updateStaff);
router.delete('/:id',   ctrl.deactivateStaff); // soft delete

module.exports = router;
