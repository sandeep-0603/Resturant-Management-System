// server.js — Phase 5: auth, staff, menu, tables, orders, reviews, analytics
const express = require('express');
const helmet  = require('helmet');
const cors    = require('cors');
const morgan  = require('morgan');
const config  = require('./config/config');
const connectDB = require('./config/db');
const http = require('http');
const { Server } = require('socket.io');
const { verifyToken } = require('./utils/auth');
const { apiLimiter, authLimiter } = require('./middleware/rate-limit.middleware');

const corsOptions = {
  origin: config.corsOrigins,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

// ── Initialise Express ────────────────────────────────────────
const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: config.corsOrigins, methods: ['GET', 'POST', 'PATCH'] },
});
global.__smartRestaurantIO = io;

io.on('connection', (socket) => {
  let claims = null;
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (token) {
    try {
      claims = verifyToken(token);
    } catch (_) {
      socket.disconnect(true);
      return;
    }
  }
  socket.on('join:restaurant', (payload) => {
    if (!payload || !payload.restaurantId || !claims) return;
    const claimedRestaurant = claims.role === 'owner'
      ? (claims.restaurantId || claims.id)
      : claims.restaurantId;
    if (!claimedRestaurant || String(claimedRestaurant) !== String(payload.restaurantId)) return;
    socket.join(`restaurant:${payload.restaurantId}`);
  });
  socket.on('join:owner', (payload) => {
    if (!payload || !payload.restaurantId || !claims) return;
    const claimedRestaurant = claims.role === 'owner'
      ? (claims.restaurantId || claims.id)
      : claims.restaurantId;
    if (!claimedRestaurant || String(claimedRestaurant) !== String(payload.restaurantId)) return;
    socket.join(`restaurant:${payload.restaurantId}:owner`);
  });
  socket.on('disconnect', () => {});
});

// ── Middleware ────────────────────────────────────────────────
app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));
app.use('/api', apiLimiter);

// ── Connect to Database ───────────────────────────────────────
connectDB();

// ── Routes ────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth',   authLimiter, require('./routes/auth.routes'));
app.use('/api/staff',  require('./routes/staff.routes'));
app.use('/api/menu',   require('./routes/menu.routes'));
app.use('/api/tables', require('./routes/table.routes'));
app.use('/api/restaurants', require('./routes/restaurant.routes'));
app.use('/api/orders', require('./routes/order.routes'));
app.use('/api/reviews',   require('./routes/review.routes'));
app.use('/api/analytics', require('./routes/analytics.routes'));

// ── 404 Handler ───────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found' });
});

// ── Global Error Handler ──────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[Error]', err);
  const status  = err.statusCode || 500;
  const message = (status >= 500 && config.nodeEnv === 'production')
    ? 'Internal Server Error'
    : (err.message || 'Internal Server Error');
  res.status(status).json({ error: message });
});

// ── Start Server (skip in test mode) ─────────────────────────
if (process.env.NODE_ENV !== 'test') {
  httpServer.listen(config.port, () => {
    console.log(`[Server] Listening on http://localhost:${config.port}`);
  });
}

module.exports = app;
