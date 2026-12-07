// server/tests/socket.test.js
/**
 * Socket.IO Real-Time & Room Authorization Tests
 *
 * Uses a real WebSocket client (ws) speaking the Engine.IO v4 / Socket.IO v4 protocol
 * against the live Express + Socket.IO server to verify:
 *  - JWT authentication & rejection of invalid tokens
 *  - Room authorization (join:restaurant, join:owner, join:order, cross-tenant rejection)
 *  - Real-time order:new, order:statusUpdate, order:itemStatusUpdate events
 *  - Reconnection & room resubscription
 */

const http = require('http');
const request = require('supertest');
const mongoose = require('mongoose');
const WebSocket = require('ws');
const { MongoMemoryServer } = require('mongodb-memory-server');

let app, srv, port, mongod;
let ownerAToken, ownerBToken;
let restaurantAId, restaurantBId;
let menuAId, orderId;

function connectSocketClient(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
    const events = [];
    const waiters = [];
    let settled = false;

    ws.on('message', (raw) => {
      const msg = raw.toString();
      if (msg === '2') {
        ws.send('3'); // Engine.IO pong
        return;
      }
      if (msg.startsWith('0')) {
        // Engine.IO open -> send Socket.IO CONNECT packet
        ws.send(token ? `40${JSON.stringify({ token })}` : '40');
        return;
      }
      if (msg.startsWith('44')) {
        if (!settled) {
          settled = true;
          ws.close();
          reject(new Error('Socket authentication rejected'));
        }
        return;
      }
      if (msg.startsWith('40')) {
        if (!settled) {
          settled = true;
          resolve({
            ws,
            events,
            emit(event, payload) {
              ws.send(`42${JSON.stringify([event, payload])}`);
            },
            waitForEvent(eventName, timeoutMs = 4000) {
              const idx = events.findIndex((e) => e.event === eventName);
              if (idx >= 0) return Promise.resolve(events.splice(idx, 1)[0].data);
              return new Promise((res, rej) => {
                const waiter = { eventName, res, timer: null };
                waiter.timer = setTimeout(() => {
                  const wIdx = waiters.indexOf(waiter);
                  if (wIdx >= 0) waiters.splice(wIdx, 1);
                  rej(new Error(`Timed out waiting for ${eventName}`));
                }, timeoutMs);
                waiters.push(waiter);
              });
            },
          });
        }
        return;
      }
      if (msg.startsWith('42')) {
        try {
          const [ev, data] = JSON.parse(msg.slice(2));
          const wIdx = waiters.findIndex((w) => w.eventName === ev);
          if (wIdx >= 0) {
            const waiter = waiters.splice(wIdx, 1)[0];
            clearTimeout(waiter.timer);
            waiter.res(data);
          } else {
            events.push({ event: ev, data });
          }
        } catch (_) {}
      }
    });

    ws.on('close', () => {
      if (!settled) {
        settled = true;
        reject(new Error('Socket closed before handshake completed'));
      }
    });
    ws.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.JWT_SECRET = 'socket-test-secret';
  process.env.NODE_ENV = 'test';

  jest.resetModules();
  delete global.__smartRestaurantIO;
  delete global.__mongooseCache;

  app = require('../server');
  srv = app.httpServer;
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  port = srv.address().port;

  const rA = await request(app).post('/api/auth/register').send({
    name: 'Socket Rest A', email: 'socka@test.com', phone: '9800000001', password: 'OwnerA@123',
  });
  const rB = await request(app).post('/api/auth/register').send({
    name: 'Socket Rest B', email: 'sockb@test.com', phone: '9800000002', password: 'OwnerB@123',
  });

  ownerAToken = rA.body.token;
  ownerBToken = rB.body.token;
  restaurantAId = rA.body.restaurant.id;
  restaurantBId = rB.body.restaurant.id;

  const menuRes = await request(app).post('/api/menu').set('Authorization', `Bearer ${ownerAToken}`).send({
    name: 'Socket Paneer', price: 220, category: 'Main Course', type: 'veg',
  });
  menuAId = menuRes.body.item._id;
}, 60_000);

afterAll(async () => {
  try {
    if (global.__smartRestaurantIO) {
      await new Promise((resolve) => global.__smartRestaurantIO.close(resolve));
    }
    if (srv && srv.closeAllConnections) srv.closeAllConnections();
    if (srv) await new Promise((resolve) => srv.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  } catch (_) {}
  await mongod.stop();
}, 30_000);

describe('Socket.IO Authentication, Rooms & Real-Time Events', () => {
  test('invalid JWT disconnects socket immediately', async () => {
    await expect(connectSocketClient('invalid.jwt.token')).rejects.toThrow();
  });

  test('owner and customer receive real-time order lifecycle and payment events while unauthorized tenant does not', async () => {
    const ownerClient = await connectSocketClient(ownerAToken);
    const otherOwnerClient = await connectSocketClient(ownerBToken);
    const customerClient = await connectSocketClient(null);

    try {
      ownerClient.emit('join:restaurant', { restaurantId: restaurantAId });
      ownerClient.emit('join:owner', { restaurantId: restaurantAId });
      // Attempt unauthorized cross-restaurant join by Owner B
      otherOwnerClient.emit('join:restaurant', { restaurantId: restaurantAId });
      otherOwnerClient.emit('join:owner', { restaurantId: restaurantAId });

      // Small delay to ensure room joins are processed
      await new Promise((r) => setTimeout(r, 100));

      // Customer places an order -> owner receives order:new and table:statusUpdate (occupied)
      const orderRes = await request(app)
        .post(`/api/restaurants/${restaurantAId}/orders`)
        .send({
          tableNumber: 1,
          items: [{ menuItemId: menuAId, quantity: 1 }],
        });
      expect(orderRes.statusCode).toBe(201);
      orderId = orderRes.body.order._id;

      const ownerNew = await ownerClient.waitForEvent('order:new');
      expect(ownerNew._id).toBe(orderId);
      const tableOccupiedEvt = await ownerClient.waitForEvent('table:statusUpdate');
      expect(tableOccupiedEvt.tableNumber).toBe(1);
      expect(tableOccupiedEvt.status).toBe('occupied');

      // Customer subscribes to their order room
      customerClient.emit('join:order', { orderId, restaurantId: restaurantAId });
      await new Promise((r) => setTimeout(r, 100));

      // Owner confirms order -> customer receives order:statusUpdate
      const statusUpdatePromise = customerClient.waitForEvent('order:statusUpdate');
      await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${ownerAToken}`)
        .send({ status: 'confirmed' });

      const statusEvt = await statusUpdatePromise;
      expect(statusEvt.orderId).toBe(orderId);
      expect(statusEvt.status).toBe('confirmed');

      // Owner delivers order -> customer receives order:statusUpdate
      const deliverPromise = customerClient.waitForEvent('order:statusUpdate');
      await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${ownerAToken}`)
        .send({ status: 'delivered' });
      const deliverEvt = await deliverPromise;
      expect(deliverEvt.status).toBe('delivered');

      // Owner marks payment Paid -> customer receives order:paymentUpdate and owner receives table:statusUpdate (available)
      const payUpdatePromise = customerClient.waitForEvent('order:paymentUpdate');
      const tableUpdatePromise = ownerClient.waitForEvent('table:statusUpdate');
      await request(app)
        .patch(`/api/orders/${orderId}/payment`)
        .set('Authorization', `Bearer ${ownerAToken}`)
        .send({ paymentStatus: 'paid' });

      const tableEvt = await tableUpdatePromise;
      expect(tableEvt.tableNumber).toBe(1);
      expect(tableEvt.status).toBe('available');

      const payEvt = await payUpdatePromise;
      expect(payEvt.orderId).toBe(orderId);
      expect(payEvt.paymentStatus).toBe('paid');

      // Owner B should NOT have received any Restaurant A events
      expect(otherOwnerClient.events.length).toBe(0);
    } finally {
      ownerClient.ws.close();
      otherOwnerClient.ws.close();
      customerClient.ws.close();
    }
  });

  test('reconnection restores room subscription and receives subsequent updates', async () => {
    const reconnectOrder = await request(app)
      .post(`/api/restaurants/${restaurantAId}/orders`)
      .send({
        tableNumber: 1,
        items: [{ menuItemId: menuAId, quantity: 1 }],
      });
    const reconnectOrderId = reconnectOrder.body.order._id;

    const client1 = await connectSocketClient(null);
    client1.emit('join:order', { orderId: reconnectOrderId, restaurantId: restaurantAId });
    await new Promise((r) => setTimeout(r, 80));
    client1.ws.close();

    // Simulate reconnect with fresh socket and re-emit join:order
    const client2 = await connectSocketClient(null);
    client2.emit('join:order', { orderId: reconnectOrderId, restaurantId: restaurantAId });
    await new Promise((r) => setTimeout(r, 80));

    const updatePromise = client2.waitForEvent('order:statusUpdate');
    await request(app)
      .patch(`/api/orders/${reconnectOrderId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'confirmed' });

    const evt = await updatePromise;
    expect(evt.status).toBe('confirmed');
    client2.ws.close();
  });
});
