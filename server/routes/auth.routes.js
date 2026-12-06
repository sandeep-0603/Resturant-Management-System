// server/routes/auth.routes.js
const express = require('express');
const router = express.Router();

const authController = require('../controllers/auth.controller');
const { protect } = require('../middleware/auth.middleware');

// Owner routes
router.post('/register', authController.register);
router.post('/login',    authController.login);
router.get('/me',        protect, authController.me);

module.exports = router;
