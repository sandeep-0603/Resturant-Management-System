const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app;
let mongod;
let ownerToken;
let ownerBToken;
let restaurantId;
let restaurantBId;
let MenuItem;
let Table;
let Order;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({
    replSet: { name: 'rs0', count: 1 },
  });
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'phase3-order-test-secret';
  process.env.NODE_ENV = 'test';
  jest.resetModules();
  app = require('../server');
  MenuItem = require('../models/MenuItem');
  Table = require('../models/Table');
  Order = require('../models/Order');

  const ownerA = await request(app).post('/api/auth/register').send({
    name: 'Order Kitchen',
    email: 'order-a@test.com',
    phone: '9600000001',
    password: 'OwnerA@123',
  });
  ownerToken = ownerA.body.token;
  restaurantId = ownerA.body.restaurant.id;

  const ownerB = await request(app).post('/api/auth/register').send({
    name: 'Other Order Kitchen',
    email: 'order-b@test.com',
    phone: '9600000002',
    password: 'OwnerB@123',
  });
  ownerBToken = ownerB.body.token;
  restaurantBId = ownerB.body.restaurant.id;
}, 60_000);

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  } catch (_) {}
  await mongoose.connection.close().catch(() => {});
  await mongod.stop();
}, 15_000);

test('customer creates an order with server-calculated totals and occupied table', async () => {
  const menuRes = await request(app).get(`/api/restaurants/${restaurantId}/menu`);
  const paneer = menuRes.body.items.find((item) => item.name === 'Paneer Tikka');
  expect(paneer).toBeTruthy();

  const res = await request(app)
    .post(`/api/restaurants/${restaurantId}/orders`)
    .send({
      tableNumber: 3,
      note: 'Less spicy',
      items: [{ menuItemId: paneer._id, quantity: 2 }],
    });

  expect(res.statusCode).toBe(201);
  expect(res.body.order.subtotal).toBe(440);
  expect(res.body.order.tax).toBe(22);
  expect(res.body.order.totalAmount).toBe(462);
  expect(res.body.order.items).toHaveLength(1);
  expect(res.body.order.items[0].status).toBe('pending');
  expect(res.body.order.items[0].department).toBe('general');

  const table = await Table.findOne({ restaurant: restaurantId, tableNumber: 3 }).lean();
  expect(table.status).toBe('occupied');
});

test('public order tracking is restricted to the matching restaurant', async () => {
  const order = await Order.findOne({ restaurant: restaurantId }).lean();
  const ownRes = await request(app)
    .get(`/api/restaurants/${restaurantId}/orders/${order._id}`);
  expect(ownRes.statusCode).toBe(200);

  const wrongRes = await request(app)
    .get(`/api/restaurants/${restaurantBId}/orders/${order._id}`);
  expect(wrongRes.statusCode).toBe(404);
});

test('owner list and status updates are restaurant-scoped', async () => {
  const order = await Order.findOne({ restaurant: restaurantId });
  const wrongRes = await request(app)
    .get('/api/orders')
    .set('Authorization', `Bearer ${ownerBToken}`);
  expect(wrongRes.statusCode).toBe(200);
  expect(wrongRes.body.orders.every((item) => item.restaurant.toString() === restaurantBId)).toBe(true);

  const confirmRes = await request(app)
    .patch(`/api/orders/${order._id}/status`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ status: 'confirmed' });
  expect(confirmRes.statusCode).toBe(200);
  expect(confirmRes.body.order.status).toBe('confirmed');

  const invalidRes = await request(app)
    .patch(`/api/orders/${order._id}/status`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ status: 'paid' });
  expect(invalidRes.statusCode).toBe(409);
});

test('individual order items support validated department-status transitions', async () => {
  const order = await Order.findOne({ restaurant: restaurantId });
  const itemId = order.items[0]._id;

  const res = await request(app)
    .patch(`/api/orders/${order._id}/items/${itemId}/status`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ status: 'accepted' });
  expect(res.statusCode).toBe(200);
  expect(res.body.order.items[0].status).toBe('accepted');
  expect(res.body.order.items[0].acceptedAt).toBeTruthy();

  const invalidRes = await request(app)
    .patch(`/api/orders/${order._id}/items/${itemId}/status`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ status: 'served' });
  expect(invalidRes.statusCode).toBe(409);
});
