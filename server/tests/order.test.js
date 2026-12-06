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

  // Direct owner transition confirmed -> delivered must succeed (fixes "Invalid status" bug)
  const deliverRes = await request(app)
    .patch(`/api/orders/${order._id}/status`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ status: 'delivered' });
  expect(deliverRes.statusCode).toBe(200);
  expect(deliverRes.body.order.status).toBe('delivered');

  // Backward transition delivered -> pending must be rejected
  const invalidRes = await request(app)
    .patch(`/api/orders/${order._id}/status`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ status: 'pending' });
  expect(invalidRes.statusCode).toBe(409);
});

test('owner payment endpoint updates paymentStatus separately from delivery status and blocks duplicate paid', async () => {
  const order = await Order.findOne({ restaurant: restaurantId });

  const payRes = await request(app)
    .patch(`/api/orders/${order._id}/payment`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ paymentStatus: 'paid', paymentMethod: 'upi' });
  expect(payRes.statusCode).toBe(200);
  expect(payRes.body.order.paymentStatus).toBe('paid');
  expect(payRes.body.order.paymentMethod).toBe('upi');
  expect(payRes.body.order.status).toBe('delivered'); // delivery status preserved

  // Duplicate paid request rejected
  const dupRes = await request(app)
    .patch(`/api/orders/${order._id}/payment`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ paymentStatus: 'paid' });
  expect(dupRes.statusCode).toBe(409);
});

test('table remains occupied while another unpaid order exists and becomes available only when all orders are paid', async () => {
  const menuRes = await request(app).get(`/api/restaurants/${restaurantId}/menu`);
  const paneer = menuRes.body.items.find((item) => item.name === 'Paneer Tikka');

  const ord1 = await request(app)
    .post(`/api/restaurants/${restaurantId}/orders`)
    .send({ tableNumber: 4, items: [{ menuItemId: paneer._id, quantity: 1 }] });
  expect(ord1.statusCode).toBe(201);

  const ord2 = await request(app)
    .post(`/api/restaurants/${restaurantId}/orders`)
    .send({ tableNumber: 4, items: [{ menuItemId: paneer._id, quantity: 1 }] });
  expect(ord2.statusCode).toBe(201);

  const id1 = ord1.body.order._id;
  const id2 = ord2.body.order._id;

  // Paying before delivered must fail with 409
  const earlyPay = await request(app)
    .patch(`/api/orders/${id1}/payment`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ paymentStatus: 'paid' });
  expect(earlyPay.statusCode).toBe(409);

  // Confirm -> Deliver -> Pay order 1; table 4 must remain occupied because order 2 is unpaid
  await request(app).patch(`/api/orders/${id1}/status`).set('Authorization', `Bearer ${ownerToken}`).send({ status: 'confirmed' });
  await request(app).patch(`/api/orders/${id1}/status`).set('Authorization', `Bearer ${ownerToken}`).send({ status: 'delivered' });
  await request(app).patch(`/api/orders/${id1}/payment`).set('Authorization', `Bearer ${ownerToken}`).send({ paymentStatus: 'paid' });

  let table4 = await Table.findOne({ restaurant: restaurantId, tableNumber: 4 }).lean();
  expect(table4.status).toBe('occupied');

  // Confirm -> Deliver -> Pay order 2; now table 4 becomes available
  await request(app).patch(`/api/orders/${id2}/status`).set('Authorization', `Bearer ${ownerToken}`).send({ status: 'confirmed' });
  await request(app).patch(`/api/orders/${id2}/status`).set('Authorization', `Bearer ${ownerToken}`).send({ status: 'delivered' });
  await request(app).patch(`/api/orders/${id2}/payment`).set('Authorization', `Bearer ${ownerToken}`).send({ paymentStatus: 'paid' });

  table4 = await Table.findOne({ restaurant: restaurantId, tableNumber: 4 }).lean();
  expect(table4.status).toBe('available');
});
