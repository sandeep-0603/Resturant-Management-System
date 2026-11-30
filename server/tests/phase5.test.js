// server/tests/phase5.test.js
/**
 * Phase 5 tests — Reviews, Analytics, Settings, and Order History.
 *
 * Covers:
 *  - Customer review submission (public)
 *  - Owner review listing and moderation
 *  - Public review listing
 *  - Analytics summary and export
 *  - Order history with date-range filtering and pagination
 *  - Restaurant settings updates
 *  - Restaurant isolation for all Phase 5 endpoints
 */

const request  = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app, mongod;

// ── Shared state ───────────────────────────────────────────────────────────────
let ownerAToken, ownerBToken;
let restaurantAId, restaurantBId;
let menuItemAId, tableAId, orderAId, reviewAId;

// ── Setup ──────────────────────────────────────────────────────────────────────
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET  = 'phase5-test-secret';
  process.env.NODE_ENV    = 'test';

  jest.resetModules();
  app = require('../server');

  // Create two restaurants
  const rA = await request(app).post('/api/auth/register').send({
    name: 'Phase5 Restaurant A', email: 'p5a@test.com', phone: '9500000001', password: 'OwnerA@123',
  });
  const rB = await request(app).post('/api/auth/register').send({
    name: 'Phase5 Restaurant B', email: 'p5b@test.com', phone: '9500000002', password: 'OwnerB@123',
  });

  ownerAToken   = rA.body.token;
  ownerBToken   = rB.body.token;
  restaurantAId = rA.body.restaurant.id;
  restaurantBId = rB.body.restaurant.id;

  // Create a menu item for restaurant A (seeded items exist, but we need to know an ID)
  const menuRes = await request(app).post('/api/menu')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({ name: 'Test Biryani', price: 300, category: 'Rice', type: 'nonveg' });
  menuItemAId = menuRes.body.item._id;

  // Find a table for restaurant A (seeded)
  const tablesRes = await request(app).get('/api/tables')
    .set('Authorization', `Bearer ${ownerAToken}`);
  tableAId = tablesRes.body.tables[0]._id;
  const tableNumber = tablesRes.body.tables[0].tableNumber;

  // Create an order for restaurant A
  const orderRes = await request(app)
    .post(`/api/restaurants/${restaurantAId}/orders`)
    .send({
      tableNumber,
      items: [{ menuItemId: menuItemAId, quantity: 2 }],
      customerName: 'Test Customer',
    });
  orderAId = orderRes.body.order._id;
}, 60_000);

afterAll(async () => {
  try {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  } catch (_) {}
  await mongod.stop();
}, 15_000);

// ═══════════════════════════════════════════════════════════════════════════════
// REVIEW SUBMISSION (Public)
// ═══════════════════════════════════════════════════════════════════════════════
describe('Review Submission — POST /api/restaurants/:id/reviews', () => {
  test('201 — customer submits a review with rating and comment', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantAId}/reviews`)
      .send({
        rating: 4,
        comment: 'Great food, nice ambience!',
        customerName: 'Rahul',
        orderId: orderAId,
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.review).toMatchObject({
      rating: 4,
      comment: 'Great food, nice ambience!',
      customerName: 'Rahul',
      status: 'visible',
    });
    expect(res.body.review.restaurant).toBe(restaurantAId);
    reviewAId = res.body.review._id;
  });

  test('201 — review without orderId is accepted', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantAId}/reviews`)
      .send({ rating: 5, comment: 'Excellent!' });

    expect(res.statusCode).toBe(201);
    expect(res.body.review.customerName).toBe('Anonymous');
  });

  test('201 — review with sub-ratings accepted', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantAId}/reviews`)
      .send({
        rating: 3,
        comment: 'Average experience',
        foodRating: 4,
        serviceRating: 2,
        ambienceRating: 3,
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.review.foodRating).toBe(4);
    expect(res.body.review.serviceRating).toBe(2);
    expect(res.body.review.ambienceRating).toBe(3);
  });

  test('400 — missing rating rejected', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantAId}/reviews`)
      .send({ comment: 'No rating given' });

    expect(res.statusCode).toBe(400);
  });

  test('400 — invalid rating rejected (0)', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantAId}/reviews`)
      .send({ rating: 0 });

    expect(res.statusCode).toBe(400);
  });

  test('400 — invalid rating rejected (6)', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantAId}/reviews`)
      .send({ rating: 6 });

    expect(res.statusCode).toBe(400);
  });

  test('404 — invalid orderId for different restaurant', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantBId}/reviews`)
      .send({ rating: 3, orderId: orderAId });

    expect(res.statusCode).toBe(404);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// PUBLIC REVIEW LISTING
// ═══════════════════════════════════════════════════════════════════════════════
describe('Public Reviews — GET /api/restaurants/:id/reviews', () => {
  test('200 — returns visible reviews with average rating', async () => {
    const res = await request(app)
      .get(`/api/restaurants/${restaurantAId}/reviews`);

    expect(res.statusCode).toBe(200);
    expect(res.body.reviews.length).toBeGreaterThanOrEqual(3);
    expect(res.body).toHaveProperty('averageRating');
    expect(res.body).toHaveProperty('total');
    // All returned reviews should be visible
    res.body.reviews.forEach(r => expect(r.status).toBe('visible'));
  });

  test('200 — empty for restaurant B (no reviews)', async () => {
    const res = await request(app)
      .get(`/api/restaurants/${restaurantBId}/reviews`);

    expect(res.statusCode).toBe(200);
    expect(res.body.reviews.length).toBe(0);
    expect(res.body.averageRating).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// OWNER REVIEW LISTING & MODERATION
// ═══════════════════════════════════════════════════════════════════════════════
describe('Owner Reviews — GET /api/reviews', () => {
  test('200 — owner lists own restaurant reviews', async () => {
    const res = await request(app)
      .get('/api/reviews')
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.reviews.length).toBeGreaterThanOrEqual(3);
    expect(res.body).toHaveProperty('averageRating');
    expect(res.body).toHaveProperty('totalVisible');
  });

  test('isolation — owner B sees no reviews', async () => {
    const res = await request(app)
      .get('/api/reviews')
      .set('Authorization', `Bearer ${ownerBToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.reviews.length).toBe(0);
  });

  test('401 — unauthenticated request blocked', async () => {
    const res = await request(app).get('/api/reviews');
    expect(res.statusCode).toBe(401);
  });
});

describe('Owner Review Moderation — PATCH /api/reviews/:id/status', () => {
  test('200 — owner hides a review', async () => {
    const res = await request(app)
      .patch(`/api/reviews/${reviewAId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'hidden' });

    expect(res.statusCode).toBe(200);
    expect(res.body.review.status).toBe('hidden');
  });

  test('hidden review disappears from public listing', async () => {
    const res = await request(app)
      .get(`/api/restaurants/${restaurantAId}/reviews`);

    // The hidden review should not appear
    const hiddenReview = res.body.reviews.find(r => r._id === reviewAId);
    expect(hiddenReview).toBeUndefined();
  });

  test('200 — owner can show a hidden review again', async () => {
    const res = await request(app)
      .patch(`/api/reviews/${reviewAId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'visible' });

    expect(res.statusCode).toBe(200);
    expect(res.body.review.status).toBe('visible');
  });

  test('400 — invalid status rejected', async () => {
    const res = await request(app)
      .patch(`/api/reviews/${reviewAId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'deleted' });

    expect(res.statusCode).toBe(400);
  });

  test('404 — owner B cannot moderate owner A review', async () => {
    const res = await request(app)
      .patch(`/api/reviews/${reviewAId}/status`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ status: 'hidden' });

    expect(res.statusCode).toBe(404);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// ANALYTICS
// ═══════════════════════════════════════════════════════════════════════════════
describe('Analytics — GET /api/analytics', () => {
  test('200 — returns analytics summary', async () => {
    const res = await request(app)
      .get('/api/analytics')
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.analytics).toHaveProperty('totalRevenue');
    expect(res.body.analytics).toHaveProperty('totalOrders');
    expect(res.body.analytics).toHaveProperty('totalItems');
    expect(res.body.analytics).toHaveProperty('averageOrderValue');
    expect(res.body.analytics).toHaveProperty('averageRating');
    expect(res.body.analytics).toHaveProperty('topItems');
    expect(res.body.analytics).toHaveProperty('categoryBreakdown');
    expect(res.body.analytics).toHaveProperty('dailyRevenue');

    // We placed 1 order with 2 items of Test Biryani (₹300 each)
    expect(res.body.analytics.totalOrders).toBeGreaterThanOrEqual(1);
    expect(res.body.analytics.totalItems).toBeGreaterThanOrEqual(2);
    expect(res.body.analytics.totalRevenue).toBeGreaterThanOrEqual(600);
  });

  test('200 — analytics with date filter', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await request(app)
      .get(`/api/analytics?startDate=${today}&endDate=${today}`)
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.analytics.totalOrders).toBeGreaterThanOrEqual(1);
  });

  test('200 — analytics with future date returns zero orders', async () => {
    const res = await request(app)
      .get('/api/analytics?startDate=2099-01-01&endDate=2099-12-31')
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.analytics.totalOrders).toBe(0);
  });

  test('isolation — owner B gets empty analytics', async () => {
    const res = await request(app)
      .get('/api/analytics')
      .set('Authorization', `Bearer ${ownerBToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.analytics.totalOrders).toBe(0);
    expect(res.body.analytics.totalRevenue).toBe(0);
  });

  test('401 — unauthenticated request blocked', async () => {
    const res = await request(app).get('/api/analytics');
    expect(res.statusCode).toBe(401);
  });
});

describe('Analytics Export — GET /api/analytics/export', () => {
  test('200 — returns downloadable JSON report', async () => {
    const res = await request(app)
      .get('/api/analytics/export')
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body).toHaveProperty('exportDate');
    expect(res.body).toHaveProperty('summary');
    expect(res.body).toHaveProperty('items');
    expect(res.body).toHaveProperty('orders');
    expect(res.body).toHaveProperty('reviews');
    expect(res.body.summary.totalOrders).toBeGreaterThanOrEqual(1);
  });

  test('isolation — owner B export has zero orders', async () => {
    const res = await request(app)
      .get('/api/analytics/export')
      .set('Authorization', `Bearer ${ownerBToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.summary.totalOrders).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// ORDER HISTORY (date-range, pagination)
// ═══════════════════════════════════════════════════════════════════════════════
describe('Order History — GET /api/orders/history', () => {
  test('200 — returns orders with pagination metadata', async () => {
    const res = await request(app)
      .get('/api/orders/history')
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('orders');
    expect(res.body).toHaveProperty('total');
    expect(res.body).toHaveProperty('page');
    expect(res.body).toHaveProperty('limit');
    expect(res.body.orders.length).toBeGreaterThanOrEqual(1);
  });

  test('200 — date range filtering works', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await request(app)
      .get(`/api/orders/history?startDate=${today}&endDate=${today}`)
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.orders.length).toBeGreaterThanOrEqual(1);
  });

  test('200 — future date range returns zero orders', async () => {
    const res = await request(app)
      .get('/api/orders/history?startDate=2099-01-01&endDate=2099-12-31')
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.orders.length).toBe(0);
    expect(res.body.total).toBe(0);
  });

  test('200 — pagination limit respected', async () => {
    const res = await request(app)
      .get('/api/orders/history?limit=1&page=1')
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.orders.length).toBeLessThanOrEqual(1);
    expect(res.body.page).toBe(1);
    expect(res.body.limit).toBe(1);
  });

  test('isolation — owner B sees no orders', async () => {
    const res = await request(app)
      .get('/api/orders/history')
      .set('Authorization', `Bearer ${ownerBToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.orders.length).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// RESTAURANT SETTINGS
// ═══════════════════════════════════════════════════════════════════════════════
describe('Restaurant Settings — PUT /api/restaurants/me', () => {
  test('200 — owner updates restaurant name and settings', async () => {
    const res = await request(app)
      .put('/api/restaurants/me')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: 'Updated Restaurant A',
        settings: { taxRate: 8, currency: 'USD' },
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.restaurant.name).toBe('Updated Restaurant A');
    expect(res.body.restaurant.settings.taxRate).toBe(8);
    expect(res.body.restaurant.settings.currency).toBe('USD');
  });

  test('200 — partial settings update preserves other settings', async () => {
    const res = await request(app)
      .put('/api/restaurants/me')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ settings: { taxRate: 10 } });

    expect(res.statusCode).toBe(200);
    expect(res.body.restaurant.settings.taxRate).toBe(10);
    expect(res.body.restaurant.settings.currency).toBe('USD'); // preserved
  });

  test('200 — owner can update phone and QR base URL', async () => {
    const res = await request(app)
      .put('/api/restaurants/me')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        phone: '9500000099',
        qrBaseUrl: 'https://myrestaurant.com/menu',
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.restaurant.qrBaseUrl).toBe('https://myrestaurant.com/menu');
  });

  test('200 — settings changes reflected in public endpoint', async () => {
    const res = await request(app)
      .get(`/api/restaurants/${restaurantAId}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.restaurant.name).toBe('Updated Restaurant A');
    expect(res.body.restaurant.settings.taxRate).toBe(10);
  });

  test('401 — unauthenticated request blocked', async () => {
    const res = await request(app)
      .put('/api/restaurants/me')
      .send({ name: 'Hacked' });

    expect(res.statusCode).toBe(401);
  });

  test('password hash never returned in settings response', async () => {
    const res = await request(app)
      .get('/api/restaurants/me')
      .set('Authorization', `Bearer ${ownerAToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.restaurant).not.toHaveProperty('passwordHash');
  });
});
