const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app;
let mongod;
let ownerToken;
let ownerBToken;
let restaurantId;
let restaurantBId;
let chefToken;
let waiterToken;
let Order;
let orderId;
let itemId;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'phase4-staff-order-secret';
  process.env.NODE_ENV = 'test';
  jest.resetModules();
  app = require('../server');
  Order = require('../models/Order');

  const ownerA = await request(app).post('/api/auth/register').send({
    name: 'Staff Kitchen',
    email: 'staff-owner-a@test.com',
    phone: '9800000001',
    password: 'OwnerA@123',
  });
  ownerToken = ownerA.body.token;
  restaurantId = ownerA.body.restaurant.id;

  const ownerB = await request(app).post('/api/auth/register').send({
    name: 'Staff Other Kitchen',
    email: 'staff-owner-b@test.com',
    phone: '9800000002',
    password: 'OwnerB@123',
  });
  ownerBToken = ownerB.body.token;
  restaurantBId = ownerB.body.restaurant.id;

  const chefCreate = await request(app)
    .post('/api/staff')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      name: 'Indian Chef',
      phone: '8800000001',
      password: 'ChefP@ss123',
      role: 'chef',
      department: 'indian',
      staffId: 'S001',
    });
  expect(chefCreate.statusCode).toBe(201);

  const waiterCreate = await request(app)
    .post('/api/staff')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      name: 'Service Waiter',
      phone: '8800000002',
      password: 'Waiter@123',
      role: 'waiter',
      department: 'service',
      staffId: 'S002',
    });
  expect(waiterCreate.statusCode).toBe(201);

  const chefLogin = await request(app)
    .post('/api/auth/staff/login')
    .send({ phone: '8800000001', password: 'ChefP@ss123' });
  chefToken = chefLogin.body.token;
  expect(chefLogin.statusCode).toBe(200);

  const waiterLogin = await request(app)
    .post('/api/auth/staff/login')
    .send({ phone: '8800000002', password: 'Waiter@123' });
  waiterToken = waiterLogin.body.token;
  expect(waiterLogin.statusCode).toBe(200);

  const order = await Order.create({
    restaurant: restaurantId,
    tableNumber: 4,
    customerName: 'Guest',
    items: [
      {
        menuItem: new mongoose.Types.ObjectId(),
        name: 'Butter Chicken',
        price: 350,
        quantity: 1,
        category: 'Main Course',
        department: 'indian',
        status: 'pending',
      },
      {
        menuItem: new mongoose.Types.ObjectId(),
        name: 'Cold Coffee',
        price: 90,
        quantity: 1,
        category: 'Drinks',
        department: 'beverages',
        status: 'pending',
      },
    ],
    subtotal: 440,
    tax: 22,
    totalAmount: 462,
  });
  orderId = order._id;
  itemId = order.items.find((item) => item.department === 'indian')._id;
}, 60_000);

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  } catch (_) {}
  await mongoose.connection.close().catch(() => {});
  await mongod.stop();
}, 15_000);

test('chef queue contains only Indian department items', async () => {
  const res = await request(app)
    .get('/api/staff/orders')
    .set('Authorization', `Bearer ${chefToken}`);
  expect(res.statusCode).toBe(200);
  expect(res.body.department).toBe('indian');
  expect(res.body.orders).toHaveLength(1);
  expect(res.body.orders[0].items).toHaveLength(1);
  expect(res.body.orders[0].items[0].department).toBe('indian');
});

test('chef can accept and preparing items in own department', async () => {
  const accepted = await request(app)
    .patch(`/api/staff/orders/${orderId}/items/${itemId}/status`)
    .set('Authorization', `Bearer ${chefToken}`)
    .send({ status: 'accepted' });
  expect(accepted.statusCode).toBe(200);
  expect(accepted.body.order.items.find((item) => item.department === 'indian').status).toBe('accepted');

  const preparing = await request(app)
    .patch(`/api/staff/orders/${orderId}/items/${itemId}/status`)
    .set('Authorization', `Bearer ${chefToken}`)
    .send({ status: 'preparing' });
  expect(preparing.statusCode).toBe(200);
});

test('staff cannot update an item outside its department', async () => {
  const res = await request(app)
    .patch(`/api/staff/orders/${orderId}/items/${itemId}/status`)
    .set('Authorization', `Bearer ${waiterToken}`)
    .send({ status: 'served' });
  expect(res.statusCode).toBe(403);
});

test('owner B cannot access staff A queues or staff A item updates', async () => {
  const queue = await request(app)
    .get('/api/staff/orders')
    .set('Authorization', `Bearer ${ownerBToken}`);
  expect(queue.statusCode).toBe(401);

  const update = await request(app)
    .patch(`/api/staff/orders/${orderId}/items/${itemId}/status`)
    .set('Authorization', `Bearer ${ownerBToken}`)
    .send({ status: 'ready' });
  expect([403, 404]).toContain(update.statusCode);
});
