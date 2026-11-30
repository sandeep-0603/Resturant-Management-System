/**
 * utils/auth.js
 * Helper functions for password hashing and JWT handling.
 */

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/config');

const SALT_ROUNDS = 12;

/**
 * Hash a plain‑text password.
 * @param {string} password
 * @returns {Promise<string>} bcrypt hash
 */
async function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * Compare a plain password with a stored hash.
 * @param {string} password
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
async function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/**
 * Generate a signed JWT for a user/restaurant.
 * Payload includes `id` and `role` (owner or staff).
 * @param {Object} payload
 * @returns {string} JWT token
 */
function generateToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

/**
 * Verify a JWT and return the decoded payload.
 * Throws if the token is invalid/expired.
 * @param {string} token
 * @returns {Object} decoded payload
 */
function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret);
}

module.exports = { hashPassword, comparePassword, generateToken, verifyToken };
