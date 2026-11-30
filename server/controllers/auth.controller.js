// server/controllers/auth.controller.js
/**
 * Authentication controller – owner registration & login.
 *
 * Security notes:
 *  - Passwords are hashed with bcrypt (12 rounds) via hashPassword().
 *  - Plaintext passwords are NEVER stored or logged.
 *  - The 'owner' role is assigned server-side only; callers cannot request it.
 *  - Password strength is validated before hashing.
 *  - Login error messages are intentionally generic to prevent user enumeration.
 */

const Restaurant = require('../models/Restaurant');
const { hashPassword, comparePassword, generateToken } = require('../utils/auth');
const { seedRestaurantDefaults } = require('../utils/seed');

// Minimum password rules: 8+ chars, at least one uppercase, one lowercase, one digit
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

function validatePassword(password) {
  if (!password || !PASSWORD_RE.test(password)) {
    return 'Password must be at least 8 characters and include uppercase, lowercase, and a number.';
  }
  return null; // valid
}

/**
 * POST /api/auth/register
 * Body: { name, email, phone, countryCode?, password }
 */
async function register(req, res, next) {
  try {
    const { name, email, phone, countryCode = '+91', password } = req.body;

    // ── Input validation ────────────────────────────────────────
    if (!name || !email || !phone || !password) {
      return res.status(400).json({ error: 'name, email, phone and password are all required.' });
    }
    const pwError = validatePassword(password);
    if (pwError) return res.status(400).json({ error: pwError });

    // ── Duplicate check ─────────────────────────────────────────
    const existing = await Restaurant.findOne({ $or: [{ email }, { phone }] });
    if (existing) {
      return res.status(409).json({ error: 'Email or phone already registered.' });
    }

    // ── Persist ─────────────────────────────────────────────────
    const passwordHash = await hashPassword(password);
    const restaurant = await Restaurant.create({ name, email, phone, countryCode, passwordHash });
    await seedRestaurantDefaults(restaurant._id);

    // ── Issue JWT (role assigned server-side – not from request body) ──
    const token = generateToken({
      id: restaurant._id,
      role: 'owner',
      restaurantId: restaurant._id.toString(),
    });

    return res.status(201).json({
      token,
      restaurant: {
        id:    restaurant._id,
        name:  restaurant.name,
        email: restaurant.email,
        phone: restaurant.phone,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/login
 * Body: { email?, phone?, password }  (email OR phone, not both required)
 */
async function login(req, res, next) {
  try {
    const { email, phone, password } = req.body;

    if (!password || (!email && !phone)) {
      return res.status(400).json({ error: 'Email or phone and password are required.' });
    }

    // Look up restaurant — same generic error for not-found and wrong-password
    // to prevent user enumeration attacks.
    const query = email ? { email: email.toLowerCase().trim() } : { phone };
    const restaurant = await Restaurant.findOne(query);

    const match = restaurant
      ? await comparePassword(password, restaurant.passwordHash)
      : false;

    if (!restaurant || !match) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const token = generateToken({
      id: restaurant._id,
      role: 'owner',
      restaurantId: restaurant._id.toString(),
    });

    return res.json({
      token,
      restaurant: {
        id:    restaurant._id,
        name:  restaurant.name,
        email: restaurant.email,
        phone: restaurant.phone,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/auth/me
 * Returns profile of the currently authenticated owner.
 * Requires: Authorization: Bearer <token>
 */
async function me(req, res, next) {
  try {
    const restaurant = await Restaurant.findById(req.user.restaurantId || req.user.id).select('-passwordHash');
    if (!restaurant) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }
    return res.json({ restaurant });
  } catch (err) {
    next(err);
  }
}

const User = require('../models/User');

/**
 * POST /api/auth/staff/login
 * Body: { phone, password }
 * Returns JWT with role, department, and restaurantId for isolation enforcement.
 */
async function staffLogin(req, res, next) {
  try {
    const { phone, password } = req.body;
    if (!phone || !password) {
      return res.status(400).json({ error: 'Phone and password are required.' });
    }

    // Select passwordHash explicitly (it has select:false on the schema)
    const user = await User.findOne({ phone, status: 'active' }).select('+passwordHash');
    const match = user ? await comparePassword(password, user.passwordHash) : false;

    if (!user || !match) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const token = generateToken({
      id:           user._id,
      role:         user.role,
      department:   user.department,
      restaurantId: user.restaurant.toString(),
      permissions:  user.permissions,
    });

    return res.json({
      token,
      user: {
        id:           user._id,
        name:         user.name,
        role:         user.role,
        department:   user.department,
        restaurantId: user.restaurant,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { register, login, me, staffLogin };
