// server/routes/analytics.routes.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/analytics.controller');
const { protect, requireOwner } = require('../middleware/auth.middleware');

// All analytics routes require owner auth
router.use(protect, requireOwner);

router.get('/',       ctrl.getAnalytics);
router.get('/export', ctrl.exportAnalytics);

module.exports = router;
