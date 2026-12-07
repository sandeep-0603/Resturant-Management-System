// server/controllers/menu.controller.js
/**
 * Menu CRUD.
 *
 * Public reads:  GET /api/menu?restaurantId=<id>   (no auth needed)
 * Owner writes:  POST / PUT / DELETE  (protect + requireOwner)
 *
 * Isolation: write operations filter by restaurant: req.user.id so an owner
 * cannot mutate another restaurant's menu items.
 */

const MenuItem = require('../models/MenuItem');

// ── Public: list menu items ───────────────────────────────────────────────────
async function listMenu(req, res, next) {
  try {
    const { restaurantId, category, type } = req.query;
    if (!restaurantId) {
      return res.status(400).json({ error: 'restaurantId query param is required.' });
    }
    const filter = { restaurant: restaurantId, available: true };
    if (category) filter.category = category;
    if (type)     filter.type     = type;

    const items = await MenuItem.find(filter).sort({ category: 1, sortOrder: 1 }).lean();
    return res.json({ items });
  } catch (err) {
    next(err);
  }
}

async function listOwnerMenu(req, res, next) {
  try {
    const items = await MenuItem.find({
      restaurant: req.user.restaurantId || req.user.id,
    }).sort({ category: 1, sortOrder: 1 }).lean();
    return res.json({ items });
  } catch (err) {
    next(err);
  }
}

// ── Public: get single item ────────────────────────────────────────────────────
async function getMenuItem(req, res, next) {
  try {
    const filter = { _id: req.params.id };
    if (req.query.restaurantId) {
      filter.restaurant = req.query.restaurantId;
    }
    const item = await MenuItem.findOne(filter).lean();
    if (!item) return res.status(404).json({ error: 'Menu item not found.' });
    return res.json({ item });
  } catch (err) {
    next(err);
  }
}

// ── Owner: create item ────────────────────────────────────────────────────────
async function createMenuItem(req, res, next) {
  try {
    const { name, description, price, category, type, image, available, sortOrder } = req.body;
    const trimmedName = String(name || '').trim();
    const parsedPrice = Number(price);
    if (!trimmedName || price === undefined || price === null || price === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0 || !category) {
      return res.status(400).json({ error: 'Valid name, non-negative price and category are required.' });
    }
    const itemData = {
      restaurant: req.user.restaurantId || req.user.id,
      name: trimmedName,
      description: description ? String(description).trim() : '',
      price: parsedPrice,
      category: String(category).trim(),
      type: type === 'nonveg' ? 'nonveg' : 'veg',
      image: typeof image === 'string' ? image : '',
      available: typeof available === 'boolean' ? available : true,
    };
    if (sortOrder !== undefined && Number.isFinite(Number(sortOrder))) {
      itemData.sortOrder = Number(sortOrder);
    }
    const item = await MenuItem.create(itemData);
    return res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
}

// ── Owner: update item ────────────────────────────────────────────────────────
async function updateMenuItem(req, res, next) {
  try {
    const { restaurant: _r, ...updates } = req.body; // strip restaurant field
    if (updates.price !== undefined) {
      const parsedPrice = Number(updates.price);
      if (updates.price === '' || updates.price === null || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return res.status(400).json({ error: 'Price must be a valid non-negative number.' });
      }
      updates.price = parsedPrice;
    }
    const item = await MenuItem.findOneAndUpdate(
      { _id: req.params.id, restaurant: req.user.restaurantId || req.user.id }, // isolation
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!item) return res.status(404).json({ error: 'Menu item not found.' });
    return res.json({ item });
  } catch (err) {
    next(err);
  }
}

// ── Owner: delete item ────────────────────────────────────────────────────────
async function deleteMenuItem(req, res, next) {
  try {
    const item = await MenuItem.findOneAndDelete({
      _id: req.params.id,
      restaurant: req.user.restaurantId || req.user.id,
    });
    if (!item) return res.status(404).json({ error: 'Menu item not found.' });
    return res.json({ message: 'Menu item deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listMenu,
  listOwnerMenu,
  getMenuItem,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
};
