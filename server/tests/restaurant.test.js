const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app;
let mongod;
let ownerToken;
let restaurantId;
let ownerBToken;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'phase1-restaurant-test-secret';
  process.env.NODE_ENV = 'test';
  jest.resetModules();
  app = require('../server');

  const ownerA = await request(app).post('/api/auth/register').send({
    name: 'Isolation Kitchen',
    email: 'isolation@test.com',
    phone: '9100000001',
    password: 'OwnerA@123',
  });
  ownerToken = ownerA.body.token;
  restaurantId = ownerA.body.restaurant.id;

  const ownerB = await request(app).post('/api/auth/register').send({
    name: 'Other Kitchen',
    email: 'other@test.com',
    phone: '9100000002',
    password: 'OwnerB@123',
  });
  ownerBToken = ownerB.body.token;
}, 60_000);

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
  } catch (_) {
  }
  await mongoose.connection.close().catch(() => {});
  await mongod.stop();
}, 15_000);

test('owner JWT includes restaurantId claim', () => {
  const [, payloadB64] = ownerToken.split('.');
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString());
  expect(payload.role).toBe('owner');
  expect(payload.restaurantId).toBe(restaurantId);
});

test('public restaurant lookup does not expose owner email or phone', async () => {
  const res = await request(app).get(`/api/restaurants/${restaurantId}`);
  expect(res.statusCode).toBe(200);
  expect(res.body.restaurant).toMatchObject({
    id: restaurantId,
    name: 'Isolation Kitchen',
  });
  expect(res.body.restaurant).not.toHaveProperty('email');
  expect(res.body.restaurant).not.toHaveProperty('phone');
});

test('authenticated owner can read own restaurant settings', async () => {
  const res = await request(app)
    .get('/api/restaurants/me')
    .set('Authorization', `Bearer ${ownerToken}`);
  expect(res.statusCode).toBe(200);
  expect(res.body.restaurant.settings.taxRate).toBe(5);
});

test('owner cannot use another owner identity in JWT-derived settings update', async () => {
  const publicLookup = await request(app).get('/api/restaurants/me');
  expect(publicLookup.statusCode).toBe(401);

  const update = await request(app)
    .put('/api/restaurants/me')
    .set('Authorization', `Bearer ${ownerBToken}`)
    .send({ name: 'Updated Other Kitchen', settings: { taxRate: 8 } });
  expect(update.statusCode).toBe(200);

  const ownerAView = await request(app)
    .get('/api/restaurants/me')
    .set('Authorization', `Bearer ${ownerToken}`);
  expect(ownerAView.body.restaurant.name).toBe('Isolation Kitchen');
  expect(ownerAView.body.restaurant.settings.taxRate).toBe(5);
});
