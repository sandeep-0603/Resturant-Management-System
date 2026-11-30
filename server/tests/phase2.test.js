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
let staffId, menuItemId, tableId;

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
// STAFF CRUD
// ═══════════════════════════════════════════════════════════════════════════════
describe('Staff CRUD — POST /api/staff', () => {
  test('201 — owner creates a staff member', async () => {
    const res = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Chef Ram', phone: '8000000001', password: 'Chef@1234', role: 'chef', department: 'indian' });

    expect(res.statusCode).toBe(201);
    expect(res.body.staff).toMatchObject({ name: 'Chef Ram', role: 'chef' });
    expect(res.body.staff).not.toHaveProperty('passwordHash');
    staffId = res.body.staff._id;
  });

  test('401 — unauthenticated request is blocked', async () => {
    const res = await request(app).post('/api/staff')
      .send({ name: 'Ghost', phone: '8000000099', password: 'Ghost@1234' });
    expect(res.statusCode).toBe(401);
  });

  test('403 — staff token cannot create staff (owner-only)', async () => {
    // Staff token has role≠owner — requireOwner should reject it
    const jwt = require('jsonwebtoken');
    const staffToken = jwt.sign(
      { id: new mongoose.Types.ObjectId(), role: 'waiter', restaurantId: restaurantAId },
      process.env.JWT_SECRET, { expiresIn: '1h' }
    );
    const res = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ name: 'X', phone: '8000000098', password: 'Test@1234' });
    expect(res.statusCode).toBe(403);
  });

  test('400 — weak password rejected', async () => {
    const res = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Weak', phone: '8000000002', password: 'weak' });
    expect(res.statusCode).toBe(400);
  });

  test('409 — duplicate phone rejected', async () => {
    const res = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Chef Ram Dup', phone: '8000000001', password: 'Chef@1234' });
    expect(res.statusCode).toBe(409);
  });
});

describe('Staff CRUD — GET /api/staff', () => {
  test('200 — owner lists own staff', async () => {
    const res = await request(app)
      .get('/api/staff')
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.staff.length).toBeGreaterThanOrEqual(1);
    // passwordHash must never appear
    res.body.staff.forEach(s => expect(s).not.toHaveProperty('passwordHash'));
  });

  test('isolation — owner B sees zero staff (none created for B)', async () => {
    const res = await request(app)
      .get('/api/staff')
      .set('Authorization', `Bearer ${ownerBToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.staff.length).toBe(0);
  });

  test('200 — get single staff member', async () => {
    const res = await request(app)
      .get(`/api/staff/${staffId}`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.staff._id).toBe(staffId);
  });

  test('404 — owner B cannot access owner A staff member', async () => {
    const res = await request(app)
      .get(`/api/staff/${staffId}`)
      .set('Authorization', `Bearer ${ownerBToken}`);
    expect(res.statusCode).toBe(404);
  });
});

describe('Staff CRUD — PATCH /api/staff/:id', () => {
  test('200 — owner updates own staff', async () => {
    const res = await request(app)
      .patch(`/api/staff/${staffId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ department: 'chinese', salary: 25000 });
    expect(res.statusCode).toBe(200);
    expect(res.body.staff.department).toBe('chinese');
    expect(res.body.staff.salary).toBe(25000);
  });

  test('404 — owner B cannot update owner A staff', async () => {
    const res = await request(app)
      .patch(`/api/staff/${staffId}`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ department: 'general' });
    expect(res.statusCode).toBe(404);
  });
});

describe('Staff CRUD — DELETE /api/staff/:id (soft)', () => {
  test('200 — deactivates staff (soft delete)', async () => {
    const res = await request(app)
      .delete(`/api/staff/${staffId}`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.staff.status).toBe('inactive');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// STAFF LOGIN
// ═══════════════════════════════════════════════════════════════════════════════
describe('Staff login — POST /api/auth/staff/login', () => {
  const STAFF = { name: 'Waiter Joe', phone: '7000000001', password: 'Staff@1234', role: 'waiter', department: 'beverages' };
  let staffToken;

  beforeAll(async () => {
    // Create a fresh active staff member for login tests
    const createRes = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send(STAFF);
    expect(createRes.statusCode).toBe(201);
  });

  test('200 — valid credentials return JWT with restaurantId + role', async () => {
    const res = await request(app)
      .post('/api/auth/staff/login')
      .send({ phone: STAFF.phone, password: STAFF.password });

    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('token');
    expect(res.body.user.role).toBe('waiter');
    expect(res.body.user.department).toBe('beverages');
    expect(res.body.user).toHaveProperty('restaurantId');
    staffToken = res.body.token;

    // Verify token payload contains restaurantId
    const [, b64] = res.body.token.split('.');
    const payload  = JSON.parse(Buffer.from(b64, 'base64url').toString());
    expect(payload).toHaveProperty('restaurantId');
    expect(payload.role).toBe('waiter');
  });

  test('401 — wrong password returns generic error', async () => {
    const res = await request(app)
      .post('/api/auth/staff/login')
      .send({ phone: STAFF.phone, password: 'Wrong@9999' });
    expect(res.statusCode).toBe(401);
  });

  test('401 — inactive staff cannot log in', async () => {
    // Deactivate the original staff member created in Staff CRUD tests
    // (they were deactivated above). Log in with their phone:
    const res = await request(app)
      .post('/api/auth/staff/login')
      .send({ phone: '8000000001', password: 'Chef@1234' });
    expect(res.statusCode).toBe(401);
  });

  test('400 — missing phone returns 400', async () => {
    const res = await request(app)
      .post('/api/auth/staff/login')
      .send({ password: 'Staff@1234' });
    expect(res.statusCode).toBe(400);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// MENU CRUD
// ═══════════════════════════════════════════════════════════════════════════════
describe('Menu CRUD — POST /api/menu', () => {
  test('201 — owner creates a menu item', async () => {
    const res = await request(app)
      .post('/api/menu')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Butter Chicken', price: 280, category: 'Main Course', type: 'nonveg' });

    expect(res.statusCode).toBe(201);
    expect(res.body.item).toMatchObject({ name: 'Butter Chicken', price: 280 });
    menuItemId = res.body.item._id;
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
