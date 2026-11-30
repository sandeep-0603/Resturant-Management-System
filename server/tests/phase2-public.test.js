const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app;
let mongod;
let ownerToken;
let restaurantId;
let otherRestaurantId;
let MenuItem;
let Table;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'phase2-public-test-secret';
  process.env.NODE_ENV = 'test';
  jest.resetModules();
  app = require('../server');
  MenuItem = require('../models/MenuItem');
  Table = require('../models/Table');

  const ownerA = await request(app).post('/api/auth/register').send({
    name: 'Public Menu Kitchen',
    email: 'public-menu@test.com',
    phone: '9300000001',
    password: 'Public@123',
  });
  ownerToken = ownerA.body.token;
  restaurantId = ownerA.body.restaurant.id;

  const ownerB = await request(app).post('/api/auth/register').send({
    name: 'Other Menu Kitchen',
    email: 'other-menu@test.com',
    phone: '9300000002',
    password: 'Public@123',
  });
  otherRestaurantId = ownerB.body.restaurant.id;

  await MenuItem.create([
    {
      restaurant: restaurantId,
      name: 'Public Paneer',
      price: 220,
      category: 'Main Course',
      type: 'veg',
      available: true,
    },
    {
      restaurant: restaurantId,
      name: 'Hidden Item',
      price: 150,
      category: 'Starters',
      type: 'veg',
      available: false,
    },
  ]);
  await MenuItem.create({
    restaurant: otherRestaurantId,
    name: 'Other Restaurant Item',
    price: 500,
    category: 'Desserts',
    type: 'veg',
    available: true,
  });
  await Table.create([
    {
      restaurant: restaurantId,
      tableNumber: 13,
      capacity: 4,
      status: 'available',
      qrToken: 'public-table-13',
    },
    {
      restaurant: otherRestaurantId,
      tableNumber: 14,
      capacity: 2,
      status: 'available',
      qrToken: 'other-table-14',
    },
  ]);
}, 60_000);

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  } catch (_) {}
  await mongoose.connection.close().catch(() => {});
  await mongod.stop();
}, 15_000);

test('public standardized menu route returns only available restaurant menu items', async () => {
  const res = await request(app).get(`/api/restaurants/${restaurantId}/menu`);
  expect(res.statusCode).toBe(200);
  expect(res.body.items.some((item) => item.name === 'Public Paneer')).toBe(true);
  expect(res.body.items.some((item) => item.name === 'Hidden Item')).toBe(false);
});

test('public standardized table route is restaurant-scoped', async () => {
  const res = await request(app).get(`/api/restaurants/${restaurantId}/tables`);
  expect(res.statusCode).toBe(200);
  expect(res.body.tables.some((table) => table.tableNumber === 13)).toBe(true);
  expect(res.body.tables.every((table) => table.restaurant?.toString() !== otherRestaurantId)).toBe(true);
});

test('authenticated owner menu read includes unavailable items only for own restaurant', async () => {
  const res = await request(app)
    .get('/api/menu/owner')
    .set('Authorization', `Bearer ${ownerToken}`);
  expect(res.statusCode).toBe(200);
  expect(res.body.items.length).toBeGreaterThanOrEqual(31);
  expect(res.body.items.every((item) => item.restaurant.toString() === restaurantId)).toBe(true);
});

test('authenticated owner table read is scoped by JWT restaurant claim', async () => {
  const res = await request(app)
    .get('/api/tables')
    .set('Authorization', `Bearer ${ownerToken}`);
  expect(res.statusCode).toBe(200);
  expect(res.body.tables.some((table) => table.tableNumber === 13)).toBe(true);
});
