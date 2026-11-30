const Restaurant = require('../models/Restaurant');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');

async function getPublicRestaurant(req, res, next) {
  try {
    const restaurant = await Restaurant.findById(req.params.restaurantId)
      .select('name countryCode qrBaseUrl settings');
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }
    return res.json({
      restaurant: {
        id: restaurant._id,
        name: restaurant.name,
        countryCode: restaurant.countryCode,
        qrBaseUrl: restaurant.qrBaseUrl,
        settings: restaurant.settings,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getMyRestaurant(req, res, next) {
  try {
    const restaurant = await Restaurant.findById(req.user.restaurantId).select('-passwordHash');
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }
    return res.json({ restaurant });
  } catch (err) {
    next(err);
  }
}

async function updateMyRestaurant(req, res, next) {
  try {
    const allowed = ['name', 'phone', 'countryCode', 'qrBaseUrl', 'settings'];
    const updates = {};
    for (const field of allowed) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        updates[field] = req.body[field];
      }
    }
    if (updates.settings) {
      const existing = await Restaurant.findById(req.user.restaurantId).select('settings');
      updates.settings = {
        taxRate: updates.settings.taxRate ?? existing.settings.taxRate,
        currency: updates.settings.currency ?? existing.settings.currency,
      };
    }
    const restaurant = await Restaurant.findOneAndUpdate(
      { _id: req.user.restaurantId },
      { $set: updates },
      { new: true, runValidators: true }
    ).select('-passwordHash');
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }
    return res.json({ restaurant });
  } catch (err) {
    next(err);
  }
}

async function getPublicMenu(req, res, next) {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const filter = { restaurant: req.params.restaurantId, available: true };
    if (category) filter.category = category;
    if (type) filter.type = type;
    const items = await MenuItem.find(filter).sort({ category: 1, sortOrder: 1 }).lean();
    return res.json({ items });
  } catch (err) {
    next(err);
  }
}

async function getPublicTables(req, res, next) {
  try {
    const tables = await Table.find({
      restaurant: req.params.restaurantId,
      status: { $ne: 'inactive' },
    }).sort({ tableNumber: 1 }).lean();
    return res.json({
      tables: tables.map((table) => ({
        id: table._id,
        tableNumber: table.tableNumber,
        status: table.status,
        capacity: table.capacity,
        section: table.section,
        qrToken: table.qrToken,
      })),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getPublicRestaurant,
  getMyRestaurant,
  updateMyRestaurant,
  getPublicMenu,
  getPublicTables,
};
