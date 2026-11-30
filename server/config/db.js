/**
 * config/db.js
 * Connects to MongoDB using Mongoose.
 * Logs connection status and handles errors gracefully.
 */

const mongoose = require('mongoose');
const config = require('./config');

async function connectDB() {
  try {
    const conn = await mongoose.connect(config.mongoUri);
    console.log(`[MongoDB] Connected: ${conn.connection.host}/${conn.connection.name}`);
  } catch (error) {
    console.error(`[MongoDB] Connection failed: ${error.message}`);
    process.exit(1);
  }

  mongoose.connection.on('error', (err) => {
    console.error('[MongoDB] Runtime error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected');
  });
}

module.exports = connectDB;
