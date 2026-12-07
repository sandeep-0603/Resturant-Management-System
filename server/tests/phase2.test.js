// server/tests/phase2.test.js
/**
 * Phase 2 tests — staff CRUD, staff login, menu CRUD, table management.
 * Covers: authorization, restaurant data isolation, validation, CRUD operations.
 */

const request  = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app, mongod;

// ── Shared state ───────────────────────────────────────────────────────────────
let ownerAToken, ownerBToken;
let restaurantAId, restaurantBId;
let menuItemId, tableId;

// ── Setup ──────────────────────────────────────────────────────────────────────
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET  = 'phase2-test-secret';
  process.env.NODE_ENV    = 'test';

  // Require app AFTER env vars are set (config.js reads at load time)
  // Use jest module isolation to avoid conflict with auth.test.js
  jest.resetModules();
  app = require('../server');

  // Create two restaurants (A and B) for isolation tests
  const rA = await request(app).post('/api/auth/register').send({
    name: 'Restaurant A', email: 'a@test.com', phone: '9000000001', password: 'OwnerA@123',
  });
  const rB = await request(app).post('/api/auth/register').send({
    name: 'Restaurant B', email: 'b@test.com', phone: '9000000002', password: 'OwnerB@123',
  });

  ownerAToken    = rA.body.token;
  ownerBToken    = rB.body.token;
  restaurantAId  = rA.body.restaurant.id;
  restaurantBId  = rB.body.restaurant.id;
}, 60_000);

afterAll(async () => {
  try {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  } catch (_) {
    // Connection may already be closing — mongod.stop() cleans up the data
  }
  await mongod.stop();
}, 15_000);

// ═══════════════════════════════════════════════════════════════════════════════
// MENU CRUD
// ═══════════════════════════════════════════════════════════════════════════════
describe('Menu CRUD — POST /api/menu', () => {
  test('201 — owner creates a menu item and fetches it from owner & public menu', async () => {
    const res = await request(app)
      .post('/api/menu')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Butter Chicken', price: 280, category: 'Main Course', type: 'nonveg' });

    expect(res.statusCode).toBe(201);
    expect(res.body.item).toMatchObject({ name: 'Butter Chicken', price: 280 });
    menuItemId = res.body.item._id;

    const ownerMenuRes = await request(app)
      .get('/api/menu/owner')
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(ownerMenuRes.statusCode).toBe(200);
    expect(ownerMenuRes.body.items.some((i) => i._id === menuItemId && i.name === 'Butter Chicken')).toBe(true);

    const publicMenuRes = await request(app)
      .get(`/api/restaurants/${restaurantAId}/menu`);
    expect(publicMenuRes.statusCode).toBe(200);
    expect(publicMenuRes.body.items.some((i) => i._id === menuItemId && i.name === 'Butter Chicken')).toBe(true);
  });

  test('401 — unauthenticated write blocked', async () => {
    const res = await request(app).post('/api/menu')
      .send({ name: 'Biryani', price: 250, category: 'Main Course' });
    expect(res.statusCode).toBe(401);
  });

  test('400 — missing required fields', async () => {
    const res = await request(app)
      .post('/api/menu')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'No Price Item' });
    expect(res.statusCode).toBe(400);
  });
});

describe('Menu CRUD — GET /api/menu (public)', () => {
  test('200 — public read returns items for a restaurant', async () => {
    const res = await request(app)
      .get(`/api/menu?restaurantId=${restaurantAId}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.items.length).toBeGreaterThanOrEqual(1);
  });

  test('isolation — GET for restaurant B includes only its seeded menu', async () => {
    const res = await request(app)
      .get(`/api/menu?restaurantId=${restaurantBId}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.items.length).toBeGreaterThanOrEqual(29);
    expect(res.body.items.every((item) => item.restaurant.toString() === restaurantBId)).toBe(true);
  });

  test('400 — missing restaurantId param', async () => {
    const res = await request(app).get('/api/menu');
    expect(res.statusCode).toBe(400);
  });

  test('200 — get single item (public)', async () => {
    const res = await request(app).get(`/api/menu/${menuItemId}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.item._id).toBe(menuItemId);
  });
});

describe('Menu CRUD — PUT /api/menu/:id', () => {
  test('200 — owner updates own item', async () => {
    const res = await request(app)
      .put(`/api/menu/${menuItemId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ price: 300 });
    expect(res.statusCode).toBe(200);
    expect(res.body.item.price).toBe(300);
  });

  test('404 — owner B cannot update owner A item (isolation)', async () => {
    const res = await request(app)
      .put(`/api/menu/${menuItemId}`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ price: 1 });
    expect(res.statusCode).toBe(404);
  });
});

describe('Menu CRUD — DELETE /api/menu/:id', () => {
  test('404 — owner B cannot delete owner A item', async () => {
    const res = await request(app)
      .delete(`/api/menu/${menuItemId}`)
      .set('Authorization', `Bearer ${ownerBToken}`);
    expect(res.statusCode).toBe(404);
  });

  test('200 — owner deletes own item', async () => {
    const res = await request(app)
      .delete(`/api/menu/${menuItemId}`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(res.statusCode).toBe(200);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// TABLE MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════
describe('Table Management — POST /api/tables', () => {
  test('201 — owner creates a table with a QR token', async () => {
    const res = await request(app)
      .post('/api/tables')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 99, capacity: 4, section: 'main' });

    expect(res.statusCode).toBe(201);
    expect(res.body.table.tableNumber).toBe(99);
    expect(res.body.table.qrToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    tableId = res.body.table._id;
  });

  test('409 — duplicate table number for same restaurant', async () => {
    const res = await request(app)
      .post('/api/tables')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ tableNumber: 99 });
    expect(res.statusCode).toBe(409);
  });

  test('201 — same table number is fine for a different restaurant (isolation)', async () => {
    const res = await request(app)
      .post('/api/tables')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ tableNumber: 99, capacity: 2 });
    expect(res.statusCode).toBe(201);
  });

  test('401 — unauthenticated request blocked', async () => {
    const res = await request(app).post('/api/tables').send({ tableNumber: 99 });
    expect(res.statusCode).toBe(401);
  });
});

describe('Table Management — GET /api/tables', () => {
  test('200 — owner lists own tables', async () => {
    const res = await request(app)
      .get('/api/tables')
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.tables.length).toBeGreaterThanOrEqual(1);
  });

  test('isolation — owner B sees only their own tables', async () => {
    const res = await request(app)
      .get('/api/tables')
      .set('Authorization', `Bearer ${ownerBToken}`);
    expect(res.statusCode).toBe(200);
    // All returned tables must belong to restaurant B
    res.body.tables.forEach(t => expect(t.restaurant).not.toBe(restaurantAId));
  });

  test('404 — owner B cannot fetch owner A table by id', async () => {
    const res = await request(app)
      .get(`/api/tables/${tableId}`)
      .set('Authorization', `Bearer ${ownerBToken}`);
    expect(res.statusCode).toBe(404);
  });
});

describe('Table Management — PATCH & QR regeneration', () => {
  test('200 — owner updates capacity', async () => {
    const res = await request(app)
      .patch(`/api/tables/${tableId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ capacity: 6, section: 'terrace' });
    expect(res.statusCode).toBe(200);
    expect(res.body.table.capacity).toBe(6);
    expect(res.body.table.section).toBe('terrace');
  });

  test('update cannot override qrToken directly', async () => {
    const originalQR = (await request(app)
      .get(`/api/tables/${tableId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)).body.table.qrToken;

    await request(app)
      .patch(`/api/tables/${tableId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ qrToken: 'hacked-token' });

    const after = await request(app)
      .get(`/api/tables/${tableId}`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(after.body.table.qrToken).toBe(originalQR); // unchanged
  });

  test('200 — regenerate QR returns new UUID token', async () => {
    const before = (await request(app)
      .get(`/api/tables/${tableId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)).body.table.qrToken;

    const res = await request(app)
      .post(`/api/tables/${tableId}/regenerate-qr`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.qrToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    expect(res.body.qrToken).not.toBe(before); // must be a fresh token
  });

  test('404 — owner B cannot regenerate owner A QR', async () => {
    const res = await request(app)
      .post(`/api/tables/${tableId}/regenerate-qr`)
      .set('Authorization', `Bearer ${ownerBToken}`);
    expect(res.statusCode).toBe(404);
  });

  test('200 — soft delete (deactivate) table', async () => {
    const res = await request(app)
      .delete(`/api/tables/${tableId}`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.table.status).toBe('inactive');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// STAFF MANAGEMENT (HR & SALARY RECORDS ONLY)
// ═══════════════════════════════════════════════════════════════════════════════
describe('Staff Management (Owner HR Records) — /api/staff', () => {
  let staffMongoId;

  test('401 — unauthenticated request is rejected', async () => {
    const res = await request(app).get('/api/staff');
    expect(res.statusCode).toBe(401);
  });

  test('201 — owner creates a staff HR record without password/login', async () => {
    const res = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        staffId: 'STF-001',
        name: 'Rahul Sharma',
        phone: '9876543210',
        address: '12 MG Road, Pune',
        designation: 'Head Chef',
        salary: 25000,
        salaryDay: 5,
        salaryStatus: 'pending',
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.staff.name).toBe('Rahul Sharma');
    expect(res.body.staff.designation).toBe('Head Chef');
    expect(res.body.staff.passwordHash).toBeUndefined();
    staffMongoId = res.body.staff._id;
  });

  test('200 — owner records salary payment and updates salaryHistory', async () => {
    const res = await request(app)
      .post(`/api/staff/${staffMongoId}/salary`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ amount: 25000, note: 'Dec 2026 Salary' });
    expect(res.statusCode).toBe(200);
    expect(res.body.staff.salaryStatus).toBe('paid');
    expect(res.body.staff.salaryHistory).toHaveLength(1);
    expect(res.body.staff.salaryHistory[0].amount).toBe(25000);
  });

  test('404 — owner B cannot access or update owner A staff record', async () => {
    const res = await request(app)
      .patch(`/api/staff/${staffMongoId}`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ salary: 100 });
    expect(res.statusCode).toBe(404);
  });

  test('200 — owner deletes staff record', async () => {
    const res = await request(app)
      .delete(`/api/staff/${staffMongoId}`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.deleted).toBe(true);
  });
});
