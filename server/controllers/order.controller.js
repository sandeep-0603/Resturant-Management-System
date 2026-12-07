const mongoose = require('mongoose');
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');
const { canTransition, isValidPaymentStatus } = require('../services/order.service');

function getSocket(io) {
  return io || global.__smartRestaurantIO;
}

/**
 * Synchronize table status in MongoDB from active/unpaid orders and emit
 * a real-time table:statusUpdate event to the restaurant room.
 */
async function syncTableStatus(restaurantId, tableNumber, io) {
  if (!tableNumber) return null;
  const activeOrder = await Order.findOne({
    restaurant: restaurantId,
    tableNumber: Number(tableNumber),
    status: { $nin: ['cancelled', 'paid'] },
    paymentStatus: { $ne: 'paid' },
  }).sort({ createdAt: -1 }).lean();

  const nextStatus = activeOrder ? 'occupied' : 'available';
  const updatedTable = await Table.findOneAndUpdate(
    { restaurant: restaurantId, tableNumber: Number(tableNumber) },
    { $set: { status: nextStatus, currentOrder: activeOrder ? activeOrder._id : null } },
    { new: true }
  );

  if (io && updatedTable) {
    io.to(`restaurant:${restaurantId}`).emit('table:statusUpdate', {
      tableId: updatedTable._id,
      tableNumber: updatedTable.tableNumber,
      status: updatedTable.status,
      currentOrder: updatedTable.currentOrder,
    });
  }
  return updatedTable;
}

async function createOrder(req, res, next) {
  let reservedTableId = null;
  let reservedRestaurantId = null;
  try {
    const restaurantId = req.params.restaurantId;
    const { tableNumber, items, note, customerName } = req.body;

    if (!Number.isInteger(Number(tableNumber)) || Number(tableNumber) < 1) {
      return res.status(400).json({ error: 'A valid tableNumber is required.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one order item is required.' });
    }

    const table = await Table.findOne({
      restaurant: restaurantId,
      tableNumber: Number(tableNumber),
      status: { $ne: 'inactive' },
    });
    if (!table) {
      return res.status(404).json({ error: 'Table not found for this restaurant.' });
    }

    const orderItems = [];
    let subtotal = 0;
    for (const requested of items) {
      const quantity = Number(requested.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({ error: 'Item quantities must be positive integers.' });
      }
      const itemId = requested.menuItemId || requested.id;
      if (!itemId || !mongoose.isValidObjectId(itemId)) {
        return res.status(400).json({ error: 'Every item must contain a valid menuItemId.' });
      }
      const menuItem = await MenuItem.findOne({
        _id: itemId,
        restaurant: restaurantId,
        available: true,
      });
      if (!menuItem) {
        return res.status(400).json({ error: 'An item is unavailable or does not belong to this restaurant.' });
      }
      const lineTotal = menuItem.price * quantity;
      subtotal += lineTotal;
      orderItems.push({
        menuItem: menuItem._id,
        name: menuItem.name,
        price: menuItem.price,
        quantity,
        category: menuItem.category,
        specialInstructions: String(requested.specialInstructions || '').trim(),
        status: 'pending',
      });
    }

    const tax = Math.round(subtotal * 0.05);
    reservedTableId = table._id;
    reservedRestaurantId = restaurantId;

    const order = await Order.create({
      restaurant: restaurantId,
      table: table._id,
      tableNumber: Number(tableNumber),
      customerName: String(customerName || 'Guest').trim().slice(0, 100),
      items: orderItems,
      totalAmount: subtotal + tax,
      subtotal,
      tax,
      status: 'pending',
      paymentStatus: 'unpaid',
      notes: String(note || '').trim(),
    });

    const updatedTable = await Table.findOneAndUpdate(
      { _id: table._id, restaurant: restaurantId },
      { $set: { status: 'occupied', currentOrder: order._id } },
      { new: true }
    );

    const io = getSocket();
    if (io) {
      io.to(`restaurant:${restaurantId}`).to(`restaurant:${restaurantId}:owner`).emit('order:new', order);
      if (updatedTable) {
        io.to(`restaurant:${restaurantId}`).emit('table:statusUpdate', {
          tableId: updatedTable._id,
          tableNumber: updatedTable.tableNumber,
          status: updatedTable.status,
          currentOrder: updatedTable.currentOrder,
        });
      }
    }
    return res.status(201).json({ order });
  } catch (err) {
    if (reservedTableId && reservedRestaurantId) {
      await syncTableStatus(reservedRestaurantId, req.body?.tableNumber, null).catch(() => {});
    }
    next(err);
  }
}

async function getPublicOrder(req, res, next) {
  try {
    const order = await Order.findOne({
      _id: req.params.orderId,
      restaurant: req.params.restaurantId,
    }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    return res.json({ order });
  } catch (err) {
    next(err);
  }
}

async function listOwnerOrders(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId || req.user.id;
    const filter = { restaurant: restaurantId };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.tableNumber) filter.tableNumber = Number(req.query.tableNumber);

    // Date range filtering (for order history)
    if (req.query.startDate || req.query.endDate) {
      filter.createdAt = {};
      if (req.query.startDate) {
        const start = new Date(req.query.startDate);
        if (!isNaN(start.getTime())) {
          start.setUTCHours(0, 0, 0, 0);
          filter.createdAt.$gte = start;
        }
      }
      if (req.query.endDate) {
        const end = new Date(req.query.endDate);
        if (!isNaN(end.getTime())) {
          end.setUTCHours(23, 59, 59, 999);
          filter.createdAt.$lte = end;
        }
      }
      if (Object.keys(filter.createdAt).length === 0) {
        delete filter.createdAt;
      }
    }

    // Pagination
    const page  = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
    const skip  = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Order.countDocuments(filter),
    ]);
    return res.json({ orders, total, page, limit });
  } catch (err) {
    next(err);
  }
}

async function getOwnerOrder(req, res, next) {
  try {
    const order = await Order.findOne({
      _id: req.params.orderId,
      restaurant: req.user.restaurantId || req.user.id,
    }).lean();
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    return res.json({ order });
  } catch (err) {
    next(err);
  }
}

async function updateOwnerOrderStatus(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId || req.user.id;
    const order = await Order.findOne({ _id: req.params.orderId, restaurant: restaurantId });
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const status = String(req.body.status || '').trim().toLowerCase();
    if (!status) {
      return res.status(400).json({ error: 'Status is required.' });
    }
    if (!canTransition(order.status, status)) {
      return res.status(409).json({
        error: `Invalid status transition from ${order.status} to ${status}.`,
      });
    }

    order.status = status;
    await order.save();

    const io = getSocket();
    let updatedTable = null;
    if (status === 'cancelled' && order.tableNumber) {
      updatedTable = await syncTableStatus(restaurantId, order.tableNumber, io);
    }

    if (io) {
      const payload = {
        orderId: order._id,
        tableNumber: order.tableNumber,
        status,
        paymentStatus: order.paymentStatus,
        updatedBy: req.user.role,
      };
      io.to(`restaurant:${restaurantId}`).emit('order:statusUpdate', payload);
      io.to(`order:${order._id}`).emit('order:statusUpdate', payload);
    }
    return res.json({ order, table: updatedTable });
  } catch (err) {
    next(err);
  }
}

async function updateOwnerOrderPayment(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId || req.user.id;
    const order = await Order.findOne({ _id: req.params.orderId, restaurant: restaurantId });
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    if (order.status === 'cancelled') {
      return res.status(409).json({ error: 'Cannot update payment for a cancelled order.' });
    }

    const paymentStatus = String(req.body.paymentStatus || '').trim().toLowerCase();
    if (!isValidPaymentStatus(paymentStatus)) {
      return res.status(400).json({ error: 'Invalid paymentStatus. Must be unpaid, paid, or refunded.' });
    }
    if (paymentStatus === 'paid' && order.paymentStatus === 'paid') {
      return res.status(409).json({ error: 'Order is already marked as paid.' });
    }
    if (paymentStatus === 'paid' && order.status !== 'delivered') {
      return res.status(409).json({ error: 'Order must be delivered before marking as paid.' });
    }

    const paymentMethod = req.body.paymentMethod
      ? String(req.body.paymentMethod).trim().toLowerCase()
      : undefined;
    if (paymentMethod && !['cash', 'card', 'upi', 'other'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Invalid paymentMethod.' });
    }

    order.paymentStatus = paymentStatus;
    if (paymentMethod) order.paymentMethod = paymentMethod;
    await order.save();

    const io = getSocket();
    let updatedTable = null;
    if (paymentStatus === 'paid' && order.tableNumber) {
      updatedTable = await syncTableStatus(restaurantId, order.tableNumber, io);
    }

    if (io) {
      const payload = {
        orderId: order._id,
        tableNumber: order.tableNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        updatedBy: req.user.role,
      };
      io.to(`restaurant:${restaurantId}`).emit('order:paymentUpdate', payload);
      io.to(`order:${order._id}`).emit('order:paymentUpdate', payload);
    }
    return res.json({ order, table: updatedTable });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createOrder,
  getPublicOrder,
  listOwnerOrders,
  getOwnerOrder,
  updateOwnerOrderStatus,
  updateOwnerOrderPayment,
};
