// server/scripts/dev-local.js
// Starts an in-memory MongoDB instance and boots the Express/Socket.IO server on PORT (default 5000).
const { MongoMemoryServer } = require('mongodb-memory-server');

async function start() {
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.NODE_ENV = process.env.NODE_ENV || 'development';

  // Ensure config.js reads the in-memory URI instead of .env's 127.0.0.1:27017
  console.log('[LocalDev] Started in-memory MongoDB at', process.env.MONGODB_URI);
  require('../server');
}

start().catch((err) => {
  console.error('[LocalDev] Failed to start:', err);
  process.exit(1);
});
