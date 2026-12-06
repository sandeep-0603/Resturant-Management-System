const mongoose = require('mongoose');
const Order = require('../models/Order');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');
const { departmentForCategory, canTransition, canTransitionItem } = require('../services/order.service');

function getSocket(io) {
  return io || global.__smartRestaurantIO;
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
      const department = departmentForCategory(menuItem.category);
      const lineTotal = menuItem.price * quantity;
      subtotal += lineTotal;
      orderItems.push({
        menuItem: menuItem._id,
        name: menuItem.name,
        price: menuItem.price,
        quantity,
        category: menuItem.category,
        specialInstructions: String(requested.specialInstructions || '').trim(),
        department,
        status: 'pending',
      });
    }

    const tax = Math.round(subtotal * 0.05);
    const reservedTable = await Table.findOneAndUpdate(
      { _id: table._id, restaurant: restaurantId, status: { $ne: 'occupied' } },
      { $set: { status: 'occupied', currentOrder: null } },
      { new: true }
    );
    if (!reservedTable) {
      return res.status(409).json({ error: 'Table is already occupied.' });
    }
    reservedTableId = reservedTable._id;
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

    await Table.findOneAndUpdate(
      { _id: table._id, restaurant: restaurantId },
      { $set: { currentOrder: order._id } }
    );

    const io = getSocket();
    if (io) {
      io.to(`restaurant:${restaurantId}`).emit('order:new', order);
      io.to(`restaurant:${restaurantId}:owner`).emit('order:new', order);
    }
    return res.status(201).json({ order });
  } catch (err) {
    if (reservedTableId) {
      await Table.findOneAndUpdate(
        { _id: reservedTableId, restaurant: reservedRestaurantId },
        { $set: { status: 'available', currentOrder: null } }
      ).catch(() => {});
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
          start.setHours(0, 0, 0, 0);
          filter.createdAt.$gte = start;
        }
      }
      if (req.query.endDate) {
        const end = new Date(req.query.endDate);
        if (!isNaN(end.getTime())) {
          end.setHours(23, 59, 59, 999);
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
    const status = req.body.status;
    if (!canTransition(order.status, status)) {
      return res.status(409).json({
        error: `Invalid status transition from ${order.status} to ${status}.`,
      });
    }
    order.status = status;
    if (status === 'paid') order.paymentStatus = 'paid';
    await order.save();

    if (status === 'paid') {
      await Table.findOneAndUpdate(
        { restaurant: restaurantId, tableNumber: order.tableNumber },
        { $set: { status: 'available', currentOrder: null } }
      );
    }
    const io = getSocket();
    if (io) {
      const payload = {
        orderId: order._id,
        status,
        updatedBy: req.user.role,
      };
      io.to(`restaurant:${restaurantId}`).emit('order:statusUpdate', payload);
      io.to(`order:${order._id}`).emit('order:statusUpdate', payload);
    }
    return res.json({ order });
  } catch (err) {
    next(err);
  }
}

async function updateStaffItemStatus(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId;
    const order = await Order.findOne({ _id: req.params.orderId, restaurant: restaurantId });
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    const item = order.items.id(req.params.itemId);
    if (!item) return res.status(404).json({ error: 'Order item not found.' });
    if (req.user.role !== 'owner' && item.department !== req.user.department) {
      return res.status(403).json({ error: 'This item is outside your department.' });
    }
    const status = req.body.status;
    const roleAllowedStatuses = {
      chef: ['accepted', 'preparing', 'ready'],
      cook: ['accepted', 'preparing', 'ready'],
      bartender: ['accepted', 'preparing', 'ready'],
      waiter: ['served'],
      host: ['served'],
      delivery: ['served'],
    };
    if (req.user.role !== 'owner' && !roleAllowedStatuses[req.user.role]?.includes(status)) {
      return res.status(403).json({ error: 'Your role cannot perform this item status.' });
    }
    if (!canTransitionItem(item.status, status)) {
      return res.status(409).json({
        error: `Invalid item status transition from ${item.status} to ${status}.`,
      });
    }
    item.status = status;
    if (status === 'accepted') item.acceptedAt = new Date();
    if (status === 'preparing') item.preparingAt = new Date();
    if (status === 'ready') item.readyAt = new Date();
    if (status === 'served') item.servedAt = new Date();
    if (status === 'accepted' || status === 'preparing') item.assignedTo = req.user.id;
    await order.save();

    const io = getSocket();
    if (io) {
      const payload = {
        orderId: order._id,
        itemId: item._id,
        itemName: item.name,
        status,
        department: item.department,
      };
      io.to(`restaurant:${restaurantId}`).emit('order:itemStatusUpdate', payload);
      io.to(`order:${order._id}`).emit('order:itemStatusUpdate', payload);
    }
    return res.json({ order });
  } catch (err) {
    next(err);
  }
}

async function listStaffOrders(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId;
    const department = req.user.department;
    if (!restaurantId || !department) {
      return res.status(401).json({ error: 'Invalid staff authentication claims.' });
    }
    const orders = await Order.find({
      restaurant: restaurantId,
      'items.department': department,
    }).sort({ createdAt: -1 }).lean();
    const departmentOrders = orders.map((order) => ({
      ...order,
      items: order.items.filter((item) => item.department === department),
    })).filter((order) => order.items.length > 0);
    return res.json({ orders: departmentOrders, department });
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
  updateStaffItemStatus,
  listStaffOrders,
};
