// server/tests/auth.test.js
/**
 * Phase 1 authentication tests.
 * Uses MongoMemoryServer so no real MongoDB or .env is needed.
 *
 * Covers:
 *  - Registration (happy path, missing fields, weak password, duplicate)
 *  - Login (happy path, wrong password, unknown email)
 *  - GET /api/auth/me (with valid token, without token, with bad token)
 *  - requireOwner guard (staff-role token blocked from owner-only route)
 */

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app;
let mongod;

// ── Setup & Teardown ───────────────────────────────────────────────────────────
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  // Must set env vars BEFORE requiring the app (config.js reads them at module load)
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET  = 'test-secret-key-change-in-prod';
  process.env.NODE_ENV    = 'test';
  app = require('../server');
}, 30_000); // allow time for binary download on first run

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  await mongod.stop();
}, 15_000);

// ── Fixtures ───────────────────────────────────────────────────────────────────
const OWNER = {
  name: 'The Test Kitchen',
  email: 'owner@testkitchen.com',
  phone: '9876543210',
  password: 'Secure@123',
  countryCode: '+91',
};

// ── Registration ───────────────────────────────────────────────────────────────
describe('POST /api/auth/register', () => {
  test('201 – creates restaurant and returns JWT + restaurant info', async () => {
    const res = await request(app).post('/api/auth/register').send(OWNER);
    expect(res.statusCode).toBe(201);
    expect(res.body).toHaveProperty('token');
    expect(res.body.restaurant).toMatchObject({ email: OWNER.email, name: OWNER.name });
    // passwordHash must never be returned
    expect(res.body.restaurant).not.toHaveProperty('passwordHash');
  });

  test('409 – duplicate email is rejected', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...OWNER, phone: '1111111111' }); // different phone, same email
    expect(res.statusCode).toBe(409);
    expect(res.body).toHaveProperty('error');
  });

  test('409 – duplicate phone is rejected', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...OWNER, email: 'another@example.com' }); // different email, same phone
    expect(res.statusCode).toBe(409);
    expect(res.body).toHaveProperty('error');
  });

  test('400 – missing required field returns error', async () => {
    const { password: _pw, ...noPassword } = OWNER;
    const res = await request(app).post('/api/auth/register').send(noPassword);
    expect(res.statusCode).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  test('400 – weak password is rejected', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...OWNER, email: 'new@example.com', phone: '2222222222', password: 'weakpass' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/password/i);
  });

  test('response JWT role is owner (server-assigned, not from body)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      ...OWNER,
      email: 'owner2@testkitchen.com',
      phone: '3333333333',
    });
    expect(res.statusCode).toBe(201);
    // Decode payload (no verification needed – we just check the claim)
    const [, payloadB64] = res.body.token.split('.');
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString());
    expect(payload.role).toBe('owner');
  });
});

// ── Login ──────────────────────────────────────────────────────────────────────
describe('POST /api/auth/login', () => {
  test('200 – correct credentials return JWT', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: OWNER.email, password: OWNER.password });
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('token');
  });

  test('401 – wrong password returns generic error', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: OWNER.email, password: 'WrongP@ss1' });
    expect(res.statusCode).toBe(401);
    expect(res.body).toHaveProperty('error');
    // Error should not hint whether the email exists
    expect(res.body.error.toLowerCase()).not.toMatch(/email|account/);
  });

  test('401 – unknown email returns the same generic error', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ghost@nowhere.com', password: 'Irrelevant@1' });
    expect(res.statusCode).toBe(401);
    expect(res.body).toHaveProperty('error');
  });

  test('400 – missing password returns 400', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: OWNER.email });
    expect(res.statusCode).toBe(400);
  });
});

// ── GET /api/auth/me ───────────────────────────────────────────────────────────
describe('GET /api/auth/me', () => {
  let ownerToken;

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: OWNER.email, password: OWNER.password });
    ownerToken = res.body.token;
  });

  test('200 – valid token returns restaurant profile without passwordHash', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.restaurant).toMatchObject({ email: OWNER.email });
    expect(res.body.restaurant).not.toHaveProperty('passwordHash');
  });

  test('401 – no token is rejected', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.statusCode).toBe(401);
  });

  test('401 – malformed token is rejected', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer this.is.garbage');
    expect(res.statusCode).toBe(401);
  });
});

// ── requireOwner guard ─────────────────────────────────────────────────────────
describe('requireOwner middleware', () => {
  test('403 – token with a non-owner role is blocked', async () => {
    // Forge a staff token (in production this would never be issued by our server,
    // but we test the guard directly to confirm it works)
    const jwt = require('jsonwebtoken');
    const staffToken = jwt.sign(
      { id: new mongoose.Types.ObjectId().toString(), role: 'waiter' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    // /api/auth/me uses protect but NOT requireOwner – so let's test via a
    // direct middleware unit test to ensure the function rejects staff tokens.
    const { requireOwner } = require('../middleware/auth.middleware');
    const mockReq  = { user: { role: 'waiter' } };
    const mockRes  = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const mockNext = jest.fn();
    requireOwner(mockReq, mockRes, mockNext);
    expect(mockRes.status).toHaveBeenCalledWith(403);
    expect(mockNext).not.toHaveBeenCalled();
  });

  test('calls next() when role === owner', () => {
    const { requireOwner } = require('../middleware/auth.middleware');
    const mockReq  = { user: { role: 'owner' } };
    const mockRes  = {};
    const mockNext = jest.fn();
    requireOwner(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledTimes(1);
  });
});
