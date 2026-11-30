/**
 * config/config.js
 * Loads environment variables and exports a frozen config object.
 * Validates that required variables are present at startup.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const corsOriginRaw = process.env.CORS_ORIGIN || '*';
const corsOrigins = corsOriginRaw === '*'
  ? '*'
  : corsOriginRaw.split(',').map((o) => o.trim()).filter(Boolean);

const config = {
  port:         parseInt(process.env.PORT, 10) || 5000,
  nodeEnv:      process.env.NODE_ENV || 'development',
  mongoUri:     process.env.MONGODB_URI || 'mongodb://localhost:27017/smart_restaurant',
  jwtSecret:    process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigins,
};

// ── Startup validation ──────────────────────────────────
const missing = [];
if (!config.mongoUri)   missing.push('MONGODB_URI');
if (!config.jwtSecret)  missing.push('JWT_SECRET');

if (missing.length > 0) {
  console.error(
    `[Config] Missing required environment variables: ${missing.join(', ')}\n` +
    `  Copy .env.example to .env and fill in the values.`
  );
  process.exit(1);
}

module.exports = Object.freeze(config);
