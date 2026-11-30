// server/routes/table.routes.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/table.controller');
const { protect, requireOwner } = require('../middleware/auth.middleware');

// All table routes require owner auth
router.use(protect, requireOwner);

router.get('/',                 ctrl.listTables);
router.post('/',                ctrl.createTable);
router.get('/:id',              ctrl.getTable);
router.patch('/:id',            ctrl.updateTable);
router.delete('/:id',           ctrl.deactivateTable);
router.post('/:id/regenerate-qr', ctrl.regenerateQR);

module.exports = router;
