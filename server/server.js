// server.js — Express + Socket.IO entrypoint (local & Vercel serverless compatible)
const express = require('express');
const helmet  = require('helmet');
const cors    = require('cors');
const morgan  = require('morgan');
const http    = require('http');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const config  = require('./config/config');
const connectDB = require('./config/db');
const { verifyToken } = require('./utils/auth');
const { apiLimiter, authLimiter } = require('./middleware/rate-limit.middleware');
const Order = require('./models/Order');

const corsOptions = {
  origin: config.corsOrigins,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

// ── Initialise Express & HTTP Server ──────────────────────────
const app = express();
const httpServer = http.createServer(app);

// Reuse existing Socket.IO instance if already attached in the same runtime
let io = global.__smartRestaurantIO;
if (!io) {
  io = new Server(httpServer, {
    cors: { origin: config.corsOrigins, methods: ['GET', 'POST', 'PATCH'] },
    transports: ['websocket', 'polling'],
    pingInterval: 25000,
    pingTimeout: 20000,
  });
  global.__smartRestaurantIO = io;

  // Optional Redis adapter for cross-instance Socket.IO event delivery
  if (config.redisUrl) {
    try {
      const { createAdapter } = require('@socket.io/redis-adapter');
      const { createClient } = require('redis');
      const pubClient = createClient({ url: config.redisUrl });
      const subClient = pubClient.duplicate();
      Promise.all([pubClient.connect(), subClient.connect()])
        .then(() => {
          io.adapter(createAdapter(pubClient, subClient));
          console.log('[Socket.IO] Redis adapter connected');
        })
        .catch((err) => {
          console.error('[Socket.IO] Redis adapter failed:', err.message);
        });
    } catch (err) {
      console.warn('[Socket.IO] REDIS_URL is set, but @socket.io/redis-adapter / redis is not installed:', err.message);
    }
  }

  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) {
      socket.data.claims = null;
      return next();
    }
    try {
      socket.data.claims = verifyToken(token);
      return next();
    } catch (_) {
      return next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    const claims = socket.data.claims || null;

    socket.on('join:restaurant', (payload) => {
      if (!payload || !payload.restaurantId || !claims || claims.role !== 'owner') return;
      const claimedRestaurant = claims.restaurantId || claims.id;
      if (!claimedRestaurant || String(claimedRestaurant) !== String(payload.restaurantId)) return;
      socket.join(`restaurant:${payload.restaurantId}`);
    });

    socket.on('join:owner', (payload) => {
      if (!payload || !payload.restaurantId || !claims || claims.role !== 'owner') return;
      const claimedRestaurant = claims.restaurantId || claims.id;
      if (!claimedRestaurant || String(claimedRestaurant) !== String(payload.restaurantId)) return;
      socket.join(`restaurant:${payload.restaurantId}:owner`);
    });

    // Customer order-tracking room (verified against MongoDB order + restaurant)
    socket.on('join:order', async (payload) => {
      try {
        if (!payload || !payload.orderId || !payload.restaurantId) return;
        if (!mongoose.isValidObjectId(payload.orderId) || !mongoose.isValidObjectId(payload.restaurantId)) return;
        await connectDB();
        const exists = await Order.exists({ _id: payload.orderId, restaurant: payload.restaurantId });
        if (!exists) return;
        socket.join(`order:${payload.orderId}`);
      } catch (_) {
        // Ignore invalid room join attempts
      }
    });

    socket.on('disconnect', () => {});
  });
}

// ── Middleware ────────────────────────────────────────────────
app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: '4mb' }));
app.use(morgan('dev'));
app.use('/api', apiLimiter);

// ── Ensure MongoDB Connection (cached for serverless) ─────────
connectDB().catch((err) => {
  console.error('[Startup] Initial MongoDB connection warning:', err.message);
});

app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    res.status(503).json({ error: 'Database connection unavailable.' });
  }
});

// ── Routes ────────────────────────────────────────────────────
app.get('/health', async (req, res) => {
  let dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  if (dbStatus !== 'connected') {
    try {
      await connectDB();
      dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    } catch (_) {
      dbStatus = 'error';
    }
  }
  res.json({
    status: 'ok',
    db: dbStatus,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth',        authLimiter, require('./routes/auth.routes'));
app.use('/api/menu',        require('./routes/menu.routes'));
app.use('/api/tables',      require('./routes/table.routes'));
app.use('/api/restaurants', require('./routes/restaurant.routes'));
app.use('/api/orders',      require('./routes/order.routes'));
app.use('/api/reviews',     require('./routes/review.routes'));
app.use('/api/analytics',   require('./routes/analytics.routes'));
app.use('/api/staff',       require('./routes/staff.routes'));

// ── 404 Handler ───────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found' });
});

// ── Global Error Handler ──────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[Error]', err);
  let status = err.statusCode || err.status || 500;
  if (err.type === 'entity.too.large') status = 413;
  else if (err.name === 'ValidationError' || err.name === 'CastError') status = 400;
  const message = (status >= 500 && config.isProduction)
    ? 'Internal Server Error'
    : (err.message || 'Internal Server Error');
  res.status(status).json({ error: message });
});

// ── Start Server (local dev only; skipped in tests & Vercel) ──
if (require.main === module && process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
  httpServer.listen(config.port, () => {
    console.log(`[Server] Listening on http://localhost:${config.port}`);
  });
}

app.httpServer = httpServer;
app.io = io;
module.exports = app;
