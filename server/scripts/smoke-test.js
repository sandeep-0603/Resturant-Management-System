// server/scripts/smoke-test.js
/**
 * Post-cutover / deployment smoke test.
 *
 * Usage:
 *   BASE_URL=http://localhost:5000 node scripts/smoke-test.js
 *   (or with --self-hosted to spin up an ephemeral local server + MongoMemoryServer)
 */

const assert = require('assert');

async function request(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch (_) { data = { raw: text }; }
  }
  return { status: res.status, data };
}

async function runSmoke(baseUrl) {
  const unique = Date.now().toString().slice(-6);
  const ownerPhone = `99${unique.padStart(8, '0').slice(0, 8)}`;
  const staffPhone = `88${unique.padStart(8, '0').slice(0, 8)}`;

  // 1. Health check
  const health = await request(baseUrl, '/health');
  assert.strictEqual(health.status, 200, 'Health check failed');
  assert.strictEqual(health.data.status, 'ok');
  console.log('[Smoke] 1/9 Health check passed');

  // 2. Owner registration & login
  const reg = await request(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: {
      name: `Smoke Bistro ${unique}`,
      email: `smoke-${unique}@example.com`,
      phone: ownerPhone,
      password: 'SmokeOwner@123',
    },
  });
  assert.strictEqual(reg.status, 201, `Owner register failed: ${JSON.stringify(reg.data)}`);
  const ownerToken = reg.data.token;
  const restaurantId = reg.data.restaurant.id;

  const me = await request(baseUrl, '/api/auth/me', { token: ownerToken });
  assert.strictEqual(me.status, 200, 'GET /api/auth/me failed');
  console.log('[Smoke] 2/9 Owner auth passed');

  // 3. Menu & QR tables
  const menu = await request(baseUrl, `/api/restaurants/${restaurantId}/menu`);
  assert.strictEqual(menu.status, 200);
  assert(menu.data.items.length >= 29, 'Seeded menu missing');
  const firstItem = menu.data.items[0];

  const tables = await request(baseUrl, '/api/tables', { token: ownerToken });
  assert.strictEqual(tables.status, 200);
  assert(tables.data.tables.length >= 10, 'Seeded tables missing');
  const firstTable = tables.data.tables[0];
  assert(firstTable.qrToken, 'Table QR token missing');
  console.log('[Smoke] 3/9 Menu & QR tables passed');

  // 4. Customer order placement & tracking
  const orderRes = await request(baseUrl, `/api/restaurants/${restaurantId}/orders`, {
    method: 'POST',
    body: {
      tableNumber: firstTable.tableNumber,
      items: [{ menuItemId: firstItem._id, quantity: 2 }],
      customerName: 'Smoke Guest',
    },
  });
  assert.strictEqual(orderRes.status, 201, `Order create failed: ${JSON.stringify(orderRes.data)}`);
  const orderId = orderRes.data.order._id;
  const orderItemId = orderRes.data.order.items[0]._id;
  const dept = orderRes.data.order.items[0].department;

  const track = await request(baseUrl, `/api/restaurants/${restaurantId}/orders/${orderId}`);
  assert.strictEqual(track.status, 200);
  console.log('[Smoke] 4/9 Order placement & tracking passed');

  // 5. Staff creation, login, and item status
  const staffCreate = await request(baseUrl, '/api/staff', {
    method: 'POST',
    token: ownerToken,
    body: {
      name: 'Smoke Chef',
      phone: staffPhone,
      password: 'SmokeStaff@123',
      role: 'chef',
      department: dept,
    },
  });
  assert.strictEqual(staffCreate.status, 201, `Staff create failed: ${JSON.stringify(staffCreate.data)}`);

  const staffLogin = await request(baseUrl, '/api/auth/staff/login', {
    method: 'POST',
    body: { phone: staffPhone, password: 'SmokeStaff@123' },
  });
  assert.strictEqual(staffLogin.status, 200);
  const staffToken = staffLogin.data.token;

  const itemAccept = await request(baseUrl, `/api/staff/orders/${orderId}/items/${orderItemId}/status`, {
    method: 'PATCH',
    token: staffToken,
    body: { status: 'accepted' },
  });
  assert.strictEqual(itemAccept.status, 200);
  console.log('[Smoke] 5/9 Staff workflow passed');

  // 6. Owner billing / paid transition
  for (const status of ['confirmed', 'preparing', 'ready', 'served', 'paid']) {
    const res = await request(baseUrl, `/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token: ownerToken,
      body: { status },
    });
    assert.strictEqual(res.status, 200, `Status transition to ${status} failed`);
  }
  console.log('[Smoke] 6/9 Billing & paid transition passed');

  // 7. Customer review & owner review list
  const review = await request(baseUrl, `/api/restaurants/${restaurantId}/reviews`, {
    method: 'POST',
    body: { rating: 5, comment: 'Smoke test review', orderId },
  });
  assert.strictEqual(review.status, 201);

  const ownerReviews = await request(baseUrl, '/api/reviews', { token: ownerToken });
  assert.strictEqual(ownerReviews.status, 200);
  assert(ownerReviews.data.reviews.length >= 1);
  console.log('[Smoke] 7/9 Reviews passed');

  // 8. Analytics & export
  const analytics = await request(baseUrl, '/api/analytics', { token: ownerToken });
  assert.strictEqual(analytics.status, 200);
  assert(analytics.data.analytics.totalOrders >= 1);

  const exported = await request(baseUrl, '/api/analytics/export', { token: ownerToken });
  assert.strictEqual(exported.status, 200);
  console.log('[Smoke] 8/9 Analytics & export passed');

  // 9. Order history
  const history = await request(baseUrl, '/api/orders/history', { token: ownerToken });
  assert.strictEqual(history.status, 200);
  assert(history.data.orders.length >= 1);
  console.log('[Smoke] 9/9 Order history passed');

  console.log('[Smoke] ALL 9 SMOKE CHECKS PASSED');
}

async function main() {
  const selfHosted = process.argv.includes('--self-hosted');
  if (!selfHosted) {
    const baseUrl = (process.env.BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
    await runSmoke(baseUrl);
    return;
  }

  // Self-hosted ephemeral mode for CI / local verification without external MongoDB
  const http = require('http');
  const mongoose = require('mongoose');
  const { MongoMemoryServer } = require('mongodb-memory-server');

  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'smoke-self-hosted-secret-key-32-chars';
  process.env.NODE_ENV = 'test';

  const app = require('../server');
  const srv = http.createServer(app);
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;

  try {
    await runSmoke(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
    await mongoose.connection.close();
    await mongod.stop();
  }
}

main().catch((err) => {
  console.error('[Smoke] FAILED:', err);
  process.exit(1);
});
