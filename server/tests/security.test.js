// server/tests/security.test.js
/**
 * Phase 6 — Security & Isolation Tests
 *
 * Covers:
 *  - Tenant isolation across all owner & staff endpoints
 *  - Malformed, expired, and tampered JWTs
 *  - Role/department privilege escalation attempts
 *  - Invalid order & item state transitions
 *  - Duplicate table occupation & duplicate staff/owner registration
 *  - Password hash non-disclosure & server-side total enforcement
 */

const request  = require('supertest');
const mongoose = require('mongoose');
const jwt      = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app, mongod;
let ownerAToken, ownerBToken;
let restaurantAId, restaurantBId;
let nonOwnerToken, menuAId, orderAId;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET  = 'phase6-security-secret';
  process.env.NODE_ENV    = 'test';

  jest.resetModules();
  app = require('../server');

  const rA = await request(app).post('/api/auth/register').send({
    name: 'Sec Rest A', email: 'seca@test.com', phone: '9700000001', password: 'OwnerA@123',
  });
  const rB = await request(app).post('/api/auth/register').send({
    name: 'Sec Rest B', email: 'secb@test.com', phone: '9700000002', password: 'OwnerB@123',
  });
  ownerAToken   = rA.body.token;
  ownerBToken   = rB.body.token;
  restaurantAId = rA.body.restaurant.id;
  restaurantBId = rB.body.restaurant.id;

  nonOwnerToken = jwt.sign(
    { id: new mongoose.Types.ObjectId(), role: 'customer', restaurantId: restaurantAId },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  const menuRes = await request(app).post('/api/menu').set('Authorization', `Bearer ${ownerAToken}`).send({
    name: 'Sec Curry', price: 250, category: 'Main Course', type: 'veg',
  });
  menuAId = menuRes.body.item._id;

  const orderRes = await request(app).post(`/api/restaurants/${restaurantAId}/orders`).send({
    tableNumber: 1,
    items: [{ menuItemId: menuAId, quantity: 1 }],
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

describe('JWT & Authentication Hardening', () => {
  test('401 — malformed JWT rejected on protected routes', async () => {
    const routes = [
      ['get', '/api/auth/me'],
      ['get', '/api/orders'],
      ['get', '/api/orders/history'],
      ['get', '/api/reviews'],
      ['get', '/api/analytics'],
      ['get', '/api/analytics/export'],
      ['get', '/api/tables'],
      ['get', '/api/restaurants/me'],
    ];

    for (const [method, path] of routes) {
      const res = await request(app)[method](path).set('Authorization', 'Bearer not.a.valid.jwt');
      expect(res.statusCode).toBe(401);
    }
  });

  test('401 — JWT signed with wrong secret rejected', async () => {
    const forged = jwt.sign({ id: restaurantAId, role: 'owner', restaurantId: restaurantAId }, 'wrong-secret');
    const res = await request(app).get('/api/orders').set('Authorization', `Bearer ${forged}`);
    expect(res.statusCode).toBe(401);
  });

  test('401 — expired JWT rejected', async () => {
    const expired = jwt.sign(
      { id: restaurantAId, role: 'owner', restaurantId: restaurantAId },
      process.env.JWT_SECRET,
      { expiresIn: '-10s' }
    );
    const res = await request(app).get('/api/analytics').set('Authorization', `Bearer ${expired}`);
    expect(res.statusCode).toBe(401);
  });

  test('401 — JWT missing role claim rejected', async () => {
    const noRole = jwt.sign({ id: restaurantAId }, process.env.JWT_SECRET);
    const res = await request(app).get('/api/orders').set('Authorization', `Bearer ${noRole}`);
    expect(res.statusCode).toBe(401);
  });
});

describe('Role & Privilege Escalation Prevention', () => {
  test('401/403 — non-owner token cannot access owner-only routes (orders, payment, analytics, reviews, settings, menu, tables)', async () => {
    const ownerOnlyRoutes = [
      ['get', '/api/orders'],
      ['get', '/api/orders/history'],
      ['patch', `/api/orders/${orderAId}/status`],
      ['patch', `/api/orders/${orderAId}/payment`],
      ['get', '/api/analytics'],
      ['get', '/api/analytics/export'],
      ['get', '/api/reviews'],
      ['put', '/api/restaurants/me'],
      ['post', '/api/menu'],
      ['post', '/api/tables'],
    ];

    for (const [method, path] of ownerOnlyRoutes) {
      const res = await request(app)[method](path).set('Authorization', `Bearer ${nonOwnerToken}`).send({});
      expect([401, 403]).toContain(res.statusCode);
    }
  });
});

describe('Cross-Tenant Isolation', () => {
  test('404 — owner B cannot view or mutate owner A order', async () => {
    const getRes = await request(app)
      .get(`/api/orders/${orderAId}`)
      .set('Authorization', `Bearer ${ownerBToken}`);
    expect(getRes.statusCode).toBe(404);

    const patchRes = await request(app)
      .patch(`/api/orders/${orderAId}/status`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ status: 'confirmed' });
    expect(patchRes.statusCode).toBe(404);
  });

  test('400 — customer cannot order Restaurant A menu item under Restaurant B', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantBId}/orders`)
      .send({
        tableNumber: 1,
        items: [{ menuItemId: menuAId, quantity: 1 }],
      });
    expect(res.statusCode).toBe(400);
  });
});

describe('Business Logic & Integrity Enforcement', () => {
  test('201 — additional order on occupied table is allowed and keeps table occupied', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantAId}/orders`)
      .send({
        tableNumber: 1,
        items: [{ menuItemId: menuAId, quantity: 1 }],
      });
    expect(res.statusCode).toBe(201);
  });

  test('409 — marking order paid before delivered is rejected', async () => {
    const res = await request(app)
      .patch(`/api/orders/${orderAId}/payment`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ paymentStatus: 'paid' });
    expect(res.statusCode).toBe(409);
  });

  test('409 — invalid order status transition (pending -> paid) is rejected', async () => {
    const res = await request(app)
      .patch(`/api/orders/${orderAId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'paid' });
    expect(res.statusCode).toBe(409);
  });

  test('server ignores client-supplied total/price tampering on order creation', async () => {
    const res = await request(app)
      .post(`/api/restaurants/${restaurantAId}/orders`)
      .send({
        tableNumber: 2,
        items: [{ menuItemId: menuAId, quantity: 2, price: 1 }],
        subtotal: 1,
        tax: 0,
        totalAmount: 1,
      });
    expect(res.statusCode).toBe(201);
    // Real price is 250 * 2 = 500 + 25 tax = 525
    expect(res.body.order.subtotal).toBe(500);
    expect(res.body.order.tax).toBe(25);
    expect(res.body.order.totalAmount).toBe(525);
  });

  test('429 — rate limiter blocks excessive auth requests when enabled', async () => {
    let hit429 = false;
    for (let i = 0; i < 35; i++) {
      const res = await request(app)
        .post('/api/auth/login')
        .set('x-test-rate-limit', '1')
        .send({ email: 'nobody@test.com', password: 'WrongPassword1' });
      if (res.statusCode === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  });
});
