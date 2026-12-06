// server/controllers/analytics.controller.js
/**
 * Phase 5 — Analytics computed from MongoDB orders.
 *
 * Owner:  GET /api/analytics         (summary stats)
 *         GET /api/analytics/export  (JSON export)
 *
 * All analytics are computed on-the-fly from Order documents,
 * not from stale cached summaries.
 */

const Order  = require('../models/Order');
const Review = require('../models/Review');

// ── Owner: get analytics summary ─────────────────────────────────────────────
async function getAnalytics(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId || req.user.id;

    // Date range filter (optional)
    const dateFilter = { restaurant: restaurantId };
    if (req.query.startDate || req.query.endDate) {
      dateFilter.createdAt = {};
      if (req.query.startDate) {
        const start = new Date(req.query.startDate);
        if (!isNaN(start.getTime())) {
          start.setUTCHours(0, 0, 0, 0);
          dateFilter.createdAt.$gte = start;
        }
      }
      if (req.query.endDate) {
        const end = new Date(req.query.endDate);
        if (!isNaN(end.getTime())) {
          end.setUTCHours(23, 59, 59, 999);
          dateFilter.createdAt.$lte = end;
        }
      }
      if (Object.keys(dateFilter.createdAt).length === 0) {
        delete dateFilter.createdAt;
      }
    }

    const orders = await Order.find(dateFilter).lean();

    // ── Revenue summary ──────────────────────────────────────
    let totalRevenue    = 0;
    let totalOrders     = orders.length;
    let paidOrders      = 0;
    let cancelledOrders = 0;
    let totalItems      = 0;
    const itemCounts    = {};   // { itemName: { quantity, revenue } }
    const categoryCounts = {};  // { category: { quantity, revenue } }
    const dailyRevenue  = {};   // { 'YYYY-MM-DD': revenue }

    for (const order of orders) {
      const amount = Number(order.totalAmount) || 0;
      totalRevenue += amount;

      if (order.paymentStatus === 'paid' || order.status === 'paid') paidOrders++;
      if (order.status === 'cancelled') cancelledOrders++;

      const dateKey = new Date(order.createdAt).toISOString().slice(0, 10);
      dailyRevenue[dateKey] = (dailyRevenue[dateKey] || 0) + amount;

      for (const item of (order.items || [])) {
        const qty = Number(item.quantity) || 1;
        totalItems += qty;
        const lineRevenue = (Number(item.price) || 0) * qty;

        // Item-level
        const itemName = item.name || 'Unknown';
        if (!itemCounts[itemName]) itemCounts[itemName] = { quantity: 0, revenue: 0 };
        itemCounts[itemName].quantity += qty;
        itemCounts[itemName].revenue += lineRevenue;

        // Category-level
        const cat = item.category || 'Other';
        if (!categoryCounts[cat]) categoryCounts[cat] = { quantity: 0, revenue: 0 };
        categoryCounts[cat].quantity += qty;
        categoryCounts[cat].revenue += lineRevenue;
      }
    }

    // Top items sorted by quantity
    const topItems = Object.entries(itemCounts)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 20);

    // Category breakdown
    const categoryBreakdown = Object.entries(categoryCounts)
      .map(([category, data]) => ({ category, ...data }))
      .sort((a, b) => b.revenue - a.revenue);

    // Average rating from reviews
    const reviews = await Review.find({ restaurant: restaurantId, status: 'visible' }).lean();
    const avgRating = reviews.length > 0
      ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10
      : 0;

    return res.json({
      analytics: {
        totalRevenue,
        totalOrders,
        paidOrders,
        cancelledOrders,
        totalItems,
        averageOrderValue: totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0,
        averageRating: avgRating,
        totalReviews: reviews.length,
        topItems,
        categoryBreakdown,
        dailyRevenue,
      },
    });
  } catch (err) {
    next(err);
  }
}

// ── Owner: export analytics as JSON ──────────────────────────────────────────
async function exportAnalytics(req, res, next) {
  try {
    const restaurantId = req.user.restaurantId || req.user.id;

    // Date range filter
    const dateFilter = { restaurant: restaurantId };
    if (req.query.startDate || req.query.endDate) {
      dateFilter.createdAt = {};
      if (req.query.startDate) {
        const start = new Date(req.query.startDate);
        if (!isNaN(start.getTime())) {
          start.setUTCHours(0, 0, 0, 0);
          dateFilter.createdAt.$gte = start;
        }
      }
      if (req.query.endDate) {
        const end = new Date(req.query.endDate);
        if (!isNaN(end.getTime())) {
          end.setUTCHours(23, 59, 59, 999);
          dateFilter.createdAt.$lte = end;
        }
      }
      if (Object.keys(dateFilter.createdAt).length === 0) {
        delete dateFilter.createdAt;
      }
    }

    const orders = await Order.find(dateFilter).sort({ createdAt: -1 }).lean();
    const reviews = await Review.find({ restaurant: restaurantId, status: 'visible' })
      .sort({ createdAt: -1 }).lean();

    // Build export report
    let totalRevenue = 0;
    let totalItems   = 0;
    const itemSummary = {};

    for (const order of orders) {
      totalRevenue += Number(order.totalAmount) || 0;
      for (const item of (order.items || [])) {
        const qty = Number(item.quantity) || 1;
        totalItems += qty;
        const name = item.name || 'Unknown';
        if (!itemSummary[name]) itemSummary[name] = { quantity: 0, revenue: 0 };
        itemSummary[name].quantity += qty;
        itemSummary[name].revenue += (Number(item.price) || 0) * qty;
      }
    }

    const report = {
      exportDate: new Date().toISOString(),
      restaurantId,
      summary: {
        totalOrders: orders.length,
        totalRevenue,
        totalItems,
        averageOrderValue: orders.length > 0 ? Math.round(totalRevenue / orders.length) : 0,
        averageRating: reviews.length > 0
          ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10
          : 0,
        totalReviews: reviews.length,
      },
      items: Object.entries(itemSummary)
        .map(([name, data]) => ({ name, ...data }))
        .sort((a, b) => b.quantity - a.quantity),
      orders: orders.map(o => ({
        id: o._id,
        tableNumber: o.tableNumber,
        status: o.status,
        paymentStatus: o.paymentStatus,
        totalAmount: o.totalAmount,
        items: (o.items || []).map(i => ({
          name: i.name,
          quantity: i.quantity,
          price: i.price,
        })),
        createdAt: o.createdAt,
      })),
      reviews: reviews.map(r => ({
        id: r._id,
        rating: r.rating,
        comment: r.comment,
        customerName: r.customerName,
        createdAt: r.createdAt,
      })),
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition',
      `attachment; filename="analytics-${restaurantId}-${new Date().toISOString().slice(0, 10)}.json"`);
    return res.json(report);
  } catch (err) {
    next(err);
  }
}

module.exports = { getAnalytics, exportAnalytics };
