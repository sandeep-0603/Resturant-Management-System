const express = require('express');
const { protect, requireOwner } = require('../middleware/auth.middleware');
const {
  listStaff,
  createStaff,
  updateStaff,
  recordSalaryPayment,
  deleteStaff,
} = require('../controllers/staff.controller');

const router = express.Router();

router.use(protect, requireOwner);

router.get('/', listStaff);
router.post('/', createStaff);
router.patch('/:id', updateStaff);
router.post('/:id/salary', recordSalaryPayment);
router.delete('/:id', deleteStaff);

module.exports = router;
