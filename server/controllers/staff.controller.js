const Staff = require('../models/Staff');

function getRestaurantId(req) {
  return req.user.restaurantId || req.user.id;
}

async function listStaff(req, res, next) {
  try {
    const restaurantId = getRestaurantId(req);
    const filter = { restaurant: restaurantId };

    if (req.query.status && ['active', 'inactive'].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const staff = await Staff.find(filter).sort({ createdAt: -1 }).lean();
    return res.json({ staff });
  } catch (err) {
    next(err);
  }
}

async function createStaff(req, res, next) {
  try {
    const restaurantId = getRestaurantId(req);
    const name = String(req.body.name || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'Staff full name is required.' });
    }

    const staffId = String(
      req.body.staffId || `STF-${Date.now().toString().slice(-5)}`
    ).trim();
    const phone = String(req.body.phone || '').trim();
    const address = String(req.body.address || '').trim();
    const designation = String(
      req.body.designation || req.body.role || 'Staff'
    ).trim();
    const salary = Math.max(0, Number(req.body.salary) || 0);
    const salaryDay = Math.min(28, Math.max(1, parseInt(req.body.salaryDay, 10) || 1));
    const salaryStatus = req.body.salaryStatus === 'paid' ? 'paid' : 'pending';
    const joiningDate = req.body.joiningDate ? new Date(req.body.joiningDate) : new Date();
    const status = req.body.status === 'inactive' ? 'inactive' : 'active';

    const staff = await Staff.create({
      restaurant: restaurantId,
      staffId,
      name,
      phone,
      address,
      designation,
      joiningDate: isNaN(joiningDate.getTime()) ? new Date() : joiningDate,
      salary,
      salaryDay,
      salaryStatus,
      lastSalaryPaidDate: salaryStatus === 'paid' ? new Date() : null,
      salaryHistory:
        salaryStatus === 'paid' && salary > 0
          ? [{ amount: salary, paidAt: new Date(), note: 'Initial salary payment' }]
          : [],
      status,
    });

    return res.status(201).json({ staff });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A staff member with this Staff ID already exists.' });
    }
    next(err);
  }
}

async function updateStaff(req, res, next) {
  try {
    const restaurantId = getRestaurantId(req);
    const staff = await Staff.findOne({ _id: req.params.id, restaurant: restaurantId });
    if (!staff) {
      return res.status(404).json({ error: 'Staff member not found.' });
    }

    if (req.body.staffId !== undefined) staff.staffId = String(req.body.staffId).trim();
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name) return res.status(400).json({ error: 'Staff full name cannot be empty.' });
      staff.name = name;
    }
    if (req.body.phone !== undefined) staff.phone = String(req.body.phone).trim();
    if (req.body.address !== undefined) staff.address = String(req.body.address).trim();
    if (req.body.designation !== undefined || req.body.role !== undefined) {
      staff.designation = String(req.body.designation ?? req.body.role ?? 'Staff').trim();
    }
    if (req.body.joiningDate !== undefined) {
      const dt = new Date(req.body.joiningDate);
      if (!isNaN(dt.getTime())) staff.joiningDate = dt;
    }
    if (req.body.salary !== undefined) {
      staff.salary = Math.max(0, Number(req.body.salary) || 0);
    }
    if (req.body.salaryDay !== undefined) {
      staff.salaryDay = Math.min(28, Math.max(1, parseInt(req.body.salaryDay, 10) || 1));
    }
    if (req.body.salaryStatus !== undefined && ['paid', 'pending'].includes(req.body.salaryStatus)) {
      staff.salaryStatus = req.body.salaryStatus;
    }
    if (req.body.status !== undefined && ['active', 'inactive'].includes(req.body.status)) {
      staff.status = req.body.status;
    }

    await staff.save();
    return res.json({ staff });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A staff member with this Staff ID already exists.' });
    }
    next(err);
  }
}

async function recordSalaryPayment(req, res, next) {
  try {
    const restaurantId = getRestaurantId(req);
    const staff = await Staff.findOne({ _id: req.params.id, restaurant: restaurantId });
    if (!staff) {
      return res.status(404).json({ error: 'Staff member not found.' });
    }

    const amount = req.body.amount !== undefined ? Number(req.body.amount) : staff.salary;
    if (isNaN(amount) || amount < 0) {
      return res.status(400).json({ error: 'Valid salary payment amount is required.' });
    }

    const paidAt = req.body.paidAt ? new Date(req.body.paidAt) : new Date();
    const effectivePaidAt = isNaN(paidAt.getTime()) ? new Date() : paidAt;
    const note = String(req.body.note || '').trim().slice(0, 200);

    staff.salaryHistory.unshift({
      amount,
      paidAt: effectivePaidAt,
      note,
    });
    staff.lastSalaryPaidDate = effectivePaidAt;
    staff.salaryStatus = 'paid';
    await staff.save();

    return res.json({ staff });
  } catch (err) {
    next(err);
  }
}

async function deleteStaff(req, res, next) {
  try {
    const restaurantId = getRestaurantId(req);
    const deleted = await Staff.findOneAndDelete({
      _id: req.params.id,
      restaurant: restaurantId,
    });
    if (!deleted) {
      return res.status(404).json({ error: 'Staff member not found.' });
    }
    return res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listStaff,
  createStaff,
  updateStaff,
  recordSalaryPayment,
  deleteStaff,
};
