// server/tests/integration.test.js
/**
 * Phase 6 — End-to-End Integration Tests
 *
 * Tests complete customer -> owner -> staff -> billing -> review -> analytics
 * flows and verifies entity count & order total reconciliation across domains.
 */

const request  = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app, mongod;
let ownerToken, restaurantId;
let chefToken, waiterToken;
let customMenuItemId, tableNumber, orderId, orderItemId;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET  = 'phase6-integration-secret';
  process.env.NODE_ENV    = 'test';

  jest.resetModules();
  app = require('../server');
}, 60_000);

afterAll(async () => {
  try {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  } catch (_) {}
  await mongod.stop();
}, 15_000);

describe('End-to-End Customer -> Owner -> Staff -> Review -> Analytics Flow', () => {
  test('Step 1: Owner registers and receives seeded menu (29 items) and tables (10 tables)', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Integration Bistro',
      email: 'int@bistro.com',
      phone: '9600000001',
      password: 'Owner@1234',
    });

    expect(reg.statusCode).toBe(201);
    ownerToken   = reg.body.token;
    restaurantId = reg.body.restaurant.id;

    const menuRes = await request(app).get(`/api/restaurants/${restaurantId}/menu`);
    expect(menuRes.statusCode).toBe(200);
    expect(menuRes.body.items.length).toBe(29);

    const tablesRes = await request(app).get(`/api/restaurants/${restaurantId}/tables`);
    expect(tablesRes.statusCode).toBe(200);
    expect(tablesRes.body.tables.length).toBe(10);
    tableNumber = tablesRes.body.tables[0].tableNumber;
  });

  test('Step 2: Owner creates chef (indian) and waiter (general) staff accounts and logs them in', async () => {
    const chefCreate = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Chef Arjun',
        phone: '9600000011',
        password: 'Staff@1234',
        role: 'chef',
        department: 'indian',
        staffId: 'S001',
        salary: 30000,
      });
    expect(chefCreate.statusCode).toBe(201);

    const waiterCreate = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Waiter Vikram',
        phone: '9600000012',
        password: 'Staff@1234',
        role: 'waiter',
        department: 'indian',
        staffId: 'S002',
        salary: 18000,
      });
    expect(waiterCreate.statusCode).toBe(201);

    const chefLogin = await request(app)
      .post('/api/auth/staff/login')
      .send({ phone: '9600000011', password: 'Staff@1234' });
    expect(chefLogin.statusCode).toBe(200);
    chefToken = chefLogin.body.token;

    const waiterLogin = await request(app)
      .post('/api/auth/staff/login')
      .send({ phone: '9600000012', password: 'Staff@1234' });
    expect(waiterLogin.statusCode).toBe(200);
    waiterToken = waiterLogin.body.token;
  });

  test('Step 3: Owner adds a custom menu item and updates restaurant settings', async () => {
    const menuAdd = await request(app)
      .post('/api/menu')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Special Thali',
        price: 400,
        category: 'Main Course',
        type: 'veg',
      });
    expect(menuAdd.statusCode).toBe(201);
    customMenuItemId = menuAdd.body.item._id;

    const settingsRes = await request(app)
      .put('/api/restaurants/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Integration Bistro Updated', settings: { taxRate: 5, currency: 'INR' } });
    expect(settingsRes.statusCode).toBe(200);
    expect(settingsRes.body.restaurant.name).toBe('Integration Bistro Updated');
  });

  test('Step 4: Customer places order; server recalculates subtotal, 5% tax, and total and occupies table', async () => {
    const orderRes = await request(app)
      .post(`/api/restaurants/${restaurantId}/orders`)
      .send({
        tableNumber,
        customerName: 'Asha',
        items: [{ menuItemId: customMenuItemId, quantity: 2, specialInstructions: 'Less spicy' }],
        note: 'Birthday table',
      });

    expect(orderRes.statusCode).toBe(201);
    const order = orderRes.body.order;
    orderId = order._id;
    orderItemId = order.items[0]._id;

    // 2 * 400 = 800 subtotal, 5% tax = 40, total = 840
    expect(order.subtotal).toBe(800);
    expect(order.tax).toBe(40);
    expect(order.totalAmount).toBe(840);
    expect(order.items[0].department).toBe('indian');
    expect(order.items[0].status).toBe('pending');

    // Verify table is now occupied
    const tablesRes = await request(app).get(`/api/restaurants/${restaurantId}/tables`);
    const occupiedTable = tablesRes.body.tables.find(t => t.tableNumber === tableNumber);
    expect(occupiedTable.status).toBe('occupied');
  });

  test('Step 5: Chef processes item (accepted -> preparing -> ready) and Waiter marks served', async () => {
    // Chef sees the order in department queue
    const staffOrders = await request(app)
      .get('/api/staff/orders')
      .set('Authorization', `Bearer ${chefToken}`);
    expect(staffOrders.statusCode).toBe(200);
    expect(staffOrders.body.orders.length).toBe(1);

    for (const nextStatus of ['accepted', 'preparing', 'ready']) {
      const res = await request(app)
        .patch(`/api/staff/orders/${orderId}/items/${orderItemId}/status`)
        .set('Authorization', `Bearer ${chefToken}`)
        .send({ status: nextStatus });
      expect(res.statusCode).toBe(200);
      expect(res.body.order.items[0].status).toBe(nextStatus);
    }

    const servedRes = await request(app)
      .patch(`/api/staff/orders/${orderId}/items/${orderItemId}/status`)
      .set('Authorization', `Bearer ${waiterToken}`)
      .send({ status: 'served' });
    expect(servedRes.statusCode).toBe(200);
    expect(servedRes.body.order.items[0].status).toBe('served');
    expect(servedRes.body.order.items[0].servedAt).toBeTruthy();
  });

  test('Step 6: Owner transitions order through confirmed -> preparing -> ready -> served -> paid and frees table', async () => {
    for (const status of ['confirmed', 'preparing', 'ready', 'served', 'paid']) {
      const res = await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ status });
      expect(res.statusCode).toBe(200);
      expect(res.body.order.status).toBe(status);
    }

    // Table should be available again after payment
    const tablesRes = await request(app).get(`/api/restaurants/${restaurantId}/tables`);
    const freedTable = tablesRes.body.tables.find(t => t.tableNumber === tableNumber);
    expect(freedTable.status).toBe('available');
  });

  test('Step 7: Customer submits review and Owner reconciles counts & totals in Analytics, History, and Export', async () => {
    const revRes = await request(app)
      .post(`/api/restaurants/${restaurantId}/reviews`)
      .send({
        rating: 5,
        comment: 'Amazing Special Thali!',
        customerName: 'Asha',
        orderId,
      });
    expect(revRes.statusCode).toBe(201);

    const [analyticsRes, exportRes, historyRes, reviewsRes, staffRes, menuRes, tableRes] = await Promise.all([
      request(app).get('/api/analytics').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/analytics/export').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/orders/history').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/reviews').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/staff').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/menu/owner').set('Authorization', `Bearer ${ownerToken}`),
      request(app).get('/api/tables').set('Authorization', `Bearer ${ownerToken}`),
    ]);

    expect(analyticsRes.body.analytics.totalOrders).toBe(1);
    expect(analyticsRes.body.analytics.paidOrders).toBe(1);
    expect(analyticsRes.body.analytics.totalRevenue).toBe(840);
    expect(analyticsRes.body.analytics.totalItems).toBe(2);
    expect(analyticsRes.body.analytics.averageRating).toBe(5);

    expect(exportRes.body.summary.totalOrders).toBe(1);
    expect(exportRes.body.summary.totalRevenue).toBe(840);
    expect(historyRes.body.total).toBe(1);
    expect(reviewsRes.body.total).toBe(1);
    expect(staffRes.body.staff.length).toBe(2);
    expect(menuRes.body.items.length).toBe(30); // 29 seeded + 1 custom
    expect(tableRes.body.tables.length).toBe(10);
  });
});
