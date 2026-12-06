/**
 * config/db.js
 * Connects to MongoDB using Mongoose with connection caching for serverless
 * environments (Vercel Functions) and safe error handling.
 */

const mongoose = require('mongoose');
const config = require('./config');

let cached = global.__mongooseCache;
if (!cached) {
  cached = { conn: null, promise: null, listenersAttached: false };
  global.__mongooseCache = cached;
}

async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.listenersAttached) {
    cached.listenersAttached = true;
    mongoose.connection.on('error', (err) => {
      console.error('[MongoDB] Runtime error:', err.message);
    });
    mongoose.connection.on('disconnected', () => {
      console.warn('[MongoDB] Disconnected');
      cached.conn = null;
    });
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(config.mongoUri, {
        serverSelectionTimeoutMS: 10000,
      })
      .then((conn) => {
        console.log(`[MongoDB] Connected: ${conn.connection.host}/${conn.connection.name}`);
        cached.conn = conn;
        return conn;
      })
      .catch((error) => {
        cached.promise = null;
        cached.conn = null;
        console.error(`[MongoDB] Connection failed: ${error.message}`);
        throw error;
      });
  }

  return cached.promise;
}

module.exports = connectDB;
