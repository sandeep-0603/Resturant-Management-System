// server/routes/menu.routes.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/menu.controller');
const { protect, requireOwner } = require('../middleware/auth.middleware');

// ── Public reads (no auth required) ──────────────────────────────────────────
router.get('/',    ctrl.listMenu);
router.get('/owner', protect, requireOwner, ctrl.listOwnerMenu);
router.get('/:id', ctrl.getMenuItem);

// ── Owner-only writes ─────────────────────────────────────────────────────────
router.post('/',       protect, requireOwner, ctrl.createMenuItem);
router.put('/:id',     protect, requireOwner, ctrl.updateMenuItem);
router.delete('/:id',  protect, requireOwner, ctrl.deleteMenuItem);

module.exports = router;
