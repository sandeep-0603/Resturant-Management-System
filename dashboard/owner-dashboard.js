/*
=======================================================
Smart Restaurant QR-Based Ordering System
File: owner-dashboard.js
Purpose: Restaurant owner dashboard — auth, menu, orders,
         billing, tables, reviews, QR generation.
Data Layer: REST API + Socket.IO (JWT authenticated)
Session Only (sessionStorage): ownerToken, authToken,
                               currentOwner, currentRestaurant
=======================================================
*/

/* ─── STATE ─────────────────────────────────────────── */
let currentOwnerId      = null;
let currentRestaurantId = null;
let menuItems           = [];
let orders              = [];
let feedbacks           = [];
let tablesData          = {};
let editingItemId       = null;
let changingImageItemId = null;

const DEFAULT_IMAGE = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="100"%3E%3Crect fill="%23ddd" width="100" height="100"/%3E%3Ctext fill="%23999" x="50%25" y="50%25" text-anchor="middle" dy=".3em"%3ENo Image%3C/text%3E%3C/svg%3E';

const DEBUG = true;
function debugLog(...args) {
    if (DEBUG) console.log(...args);
}

function getApiToken() {
    try {
        return appStorage.get('ownerToken') || appStorage.get('authToken') || '';
    } catch (_) {
        return '';
    }
}

function hasApiAuth() {
    return Boolean(window.ApiClient && getApiToken());
}

const appStorage = (() => {
    const memory = {};
    const getStore = () => {
        try { return window.sessionStorage; } catch (e) { return null; }
    };
    return {
        get(key) {
            const store = getStore();
            return store ? store.getItem(key) : (Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null);
        },
        set(key, value) {
            const store = getStore();
            if (store) store.setItem(key, value);
            else memory[key] = String(value);
        },
        remove(key) {
            const store = getStore();
            if (store) store.removeItem(key);
            else delete memory[key];
        }
    };
})();

const AUTH_PANEL_IDS = [
    'signupForm','signupVerificationForm',
    'loginForm','loginVerificationForm',
    'forgotPasswordForm','resetVerificationForm','resetPasswordForm'
];

const COUNTRY_PHONE_DATA = [
    { flag: '\uD83C\uDDEE\uD83C\uDDF3', name: 'India',                code: '+91'  },
    { flag: '\uD83C\uDDFA\uD83C\uDDF8', name: 'United States',        code: '+1'   },
    { flag: '\uD83C\uDDEC\uD83C\uDDE7', name: 'United Kingdom',       code: '+44'  },
    { flag: '\uD83C\uDDE6\uD83C\uDDEA', name: 'United Arab Emirates', code: '+971' },
    { flag: '\uD83C\uDDE8\uD83C\uDDE6', name: 'Canada',               code: '+1'   },
    { flag: '\uD83C\uDDE6\uD83C\uDDFA', name: 'Australia',            code: '+61'  },
    { flag: '\uD83C\uDDF8\uD83C\uDDEC', name: 'Singapore',            code: '+65'  },
    { flag: '\uD83C\uDDE9\uD83C\uDDEA', name: 'Germany',              code: '+49'  },
    { flag: '\uD83C\uDDEB\uD83C\uDDF7', name: 'France',               code: '+33'  },
    { flag: '\uD83C\uDDEF\uD83C\uDDF5', name: 'Japan',                code: '+81'  }
];

/* ─── AUTH PANEL HELPERS ────────────────────────────── */
function showAuthPanel(panelId) {
    AUTH_PANEL_IDS.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = (id === panelId) ? 'block' : 'none';
    });
}

function showSignup()          { showAuthPanel('signupForm');         clearAllAuthMessages(); }
function showLogin()           { showAuthPanel('loginForm');          clearAllAuthMessages(); }
function showForgotPassword()  { showAuthPanel('forgotPasswordForm'); clearAllAuthMessages(); }

function clearAllAuthMessages() {
    ['signupError','signupVerificationError','loginError','loginVerificationError',
     'forgotPasswordError','resetVerificationError','resetPasswordError'].forEach(clearError);
    ['signupCodeInfo','loginCodeInfo','resetCodeInfo'].forEach(clearInfo);
}

function showError(id, msg) {
    const el = document.getElementById(id);
    if (el) { el.textContent = msg; el.classList.add('show'); }
}
function clearError(id) {
    const el = document.getElementById(id);
    if (el) { el.textContent = ''; el.classList.remove('show'); }
}
function showInfo(id, msg) {
    const el = document.getElementById(id);
    if (el) { el.textContent = msg; el.classList.add('show'); }
}
function clearInfo(id) {
    const el = document.getElementById(id);
    if (el) { el.textContent = ''; el.classList.remove('show'); }
}

/* ─── VALIDATION HELPERS ────────────────────────────── */
function isValidEmail(email)  { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email); }
function normalizePhone(p)    { return String(p || '').replace(/\D/g, ''); }

function isValidPhone(phone, code) {
    return code === '+91' ? /^\d{10}$/.test(phone) : /^\d{6,15}$/.test(phone);
}

function passwordError(pw) {
    if (pw.length < 8 || !/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/\d/.test(pw))
        return 'Password must be at least 8 characters and include uppercase, lowercase, and a number.';
    return '';
}

function samePhoneNumber(phone, countryCode, restaurant) {
    const inputLocal = normalizePhone(phone);
    const inputFull  = normalizePhone(countryCode) + inputLocal;
    const storedLocal = normalizePhone(restaurant?.phone);
    const storedFull  = normalizePhone(restaurant?.countryCode) + storedLocal;

    return Boolean(
        inputLocal &&
        storedLocal &&
        (
            inputLocal === storedLocal ||
            inputFull === storedFull ||
            inputFull === storedLocal ||
            storedFull === inputLocal
        )
    );
}

function matchesPhoneIdentifier(identifier, restaurant) {
    const inputDigits = normalizePhone(identifier);
    const storedLocal = normalizePhone(restaurant?.phone);
    const storedFull  = normalizePhone(restaurant?.countryCode) + storedLocal;

    return Boolean(
        inputDigits &&
        storedLocal &&
        (
            inputDigits === storedLocal ||
            inputDigits === storedFull ||
            inputDigits.endsWith(storedLocal)
        )
    );
}

function findRestaurantByIdentifier(restaurantsValue, identifier) {
    const normalizedEmail = String(identifier || '').trim().toLowerCase();

    for (const [id, restaurant] of Object.entries(restaurantsValue || {})) {
        if ((restaurant?.email || '').toLowerCase() === normalizedEmail || matchesPhoneIdentifier(identifier, restaurant)) {
            return { ...restaurant, id };
        }
    }

    return null;
}

function findRestaurantByEmailAndPhone(restaurantsValue, email, phone, countryCode) {
    for (const [id, restaurant] of Object.entries(restaurantsValue || {})) {
        if ((restaurant?.email || '').toLowerCase() === email.toLowerCase() && samePhoneNumber(phone, countryCode, restaurant)) {
            return { ...restaurant, id };
        }
    }

    return null;
}

function detachRestaurantListeners() {
    if (orderSocket) {
        orderSocket.disconnect();
        orderSocket = null;
    }
    if (typeof detachOrderHistoryListener === 'function') detachOrderHistoryListener();
}

function extractTableNumber(value) {
    const digits = normalizePhone(value);
    return digits ? String(parseInt(digits, 10)) : '';
}

function getOrderTotals(order) {
    const subtotal = (order.items || []).reduce((sum, item) => sum + ((Number(item.price) || 0) * (Number(item.quantity) || 0)), 0);
    const tax = Math.round(subtotal * 0.05);
    const total = Number(order.total ?? order.totalAmount) || (subtotal + tax);
    return { subtotal, tax, total };
}

function normalizeOrderRecord(order, id) {
    const safeItems = Array.isArray(order?.items)
        ? order.items
            .filter(item => item && item.name)
            .map(item => ({
                id: item._id ?? item.id ?? null,
                name: item.name,
                price: Number(item.price) || 0,
                quantity: Number(item.quantity) || 1,
                department: item.department || 'general',
                status: item.status || 'pending'
            }))
        : [];

    return {
        ...order,
        id,
        items: safeItems,
        tableNumber: extractTableNumber(order?.tableNumber),
        total: Number(order?.total ?? order?.totalAmount) || getOrderTotals({ items: safeItems }).total,
        status: ['pending', 'confirmed', 'preparing', 'ready', 'served', 'delivered', 'paid', 'cancelled'].includes(order?.status) ? order.status : 'pending',
        paymentStatus: order?.paymentStatus === 'paid' || order?.status === 'paid'
            ? 'paid'
            : (['unpaid', 'refunded'].includes(order?.paymentStatus) ? order.paymentStatus : 'unpaid'),
        createdAt: order?.createdAt || new Date().toISOString(),
        updatedAt: order?.updatedAt || order?.createdAt || new Date().toISOString()
    };
}

function escapeHTML(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function normalizeFeedbackRecord(feedback, id) {
    return {
        ...feedback,
        id,
        rating: Number(feedback?.rating) || 0,
        message: feedback?.message || feedback?.comment || feedback?.text || '',
        name: feedback?.name || feedback?.customerName || 'Anonymous',
        tableNumber: feedback?.tableNumber || '',
        orderId: feedback?.orderId || feedback?.order || '',
        status: feedback?.status || 'visible',
        createdAt: feedback?.createdAt || new Date().toISOString()
    };
}

/* ─── SIGNUP FLOW (JWT) ─────────────────────────────── */
function handleSignup(event) {
    event.preventDefault();
    clearError('signupError');
    clearInfo('signupCodeInfo');

    const name        = document.getElementById('restaurantName').value.trim();
    const email       = document.getElementById('ownerEmail').value.trim().toLowerCase();
    const countryCode = document.getElementById('ownerCountryCode').value;
    const phone       = normalizePhone(document.getElementById('ownerPhoneNumber').value);
    const password    = document.getElementById('ownerPassword').value.trim();

    if (!window.ApiClient)                      { showError('signupError', 'API client is not ready. Please refresh.'); return; }
    if (!name || !email || !phone || !password) { showError('signupError', 'All fields are required.'); return; }
    if (!isValidEmail(email))                   { showError('signupError', 'Please enter a valid email.'); return; }
    if (!isValidPhone(phone, countryCode))      { showError('signupError', 'Please enter a valid phone number.'); return; }
    const pwErr = passwordError(password);
    if (pwErr) { showError('signupError', pwErr); return; }

    window.ApiClient.request('/api/auth/register', {
        method: 'POST',
        body: { name, email, phone, countryCode, password },
    }).then((registered) => {
        appStorage.set('ownerToken', registered.token);
        appStorage.set('authToken', registered.token);
        appStorage.set('currentOwner', registered.restaurant.id);
        appStorage.set('currentRestaurant', registered.restaurant.id);
        currentOwnerId = registered.restaurant.id;
        currentRestaurantId = registered.restaurant.id;
        openDashboard();
    }).catch((err) => {
        showError('signupError', err?.message || 'Failed to create account. Please try again.');
        console.error(err);
    });
}

function verifySignupCode(event) { if (event) event.preventDefault(); showSignup(); }
function resendSignupCode() {}
function backToSignupFromVerification() { showSignup(); }

/* ─── LOGIN FLOW (JWT) ──────────────────────────────── */
function handleLogin(event) {
    event.preventDefault();
    clearError('loginError');
    clearInfo('loginCodeInfo');

    const identifier = document.getElementById('loginIdentifier').value.trim();
    const password   = document.getElementById('loginPassword').value.trim();

    if (!window.ApiClient)         { showError('loginError', 'API client is not ready. Please refresh.'); return; }
    if (!identifier || !password)  { showError('loginError', 'Please fill in all fields.'); return; }

    const body = identifier.includes('@')
        ? { email: identifier.toLowerCase(), password }
        : { phone: normalizePhone(identifier), password };

    window.ApiClient.request('/api/auth/login', {
        method: 'POST',
        body,
    }).then((loggedIn) => {
        appStorage.set('ownerToken', loggedIn.token);
        appStorage.set('authToken', loggedIn.token);
        appStorage.set('currentOwner', loggedIn.restaurant.id);
        appStorage.set('currentRestaurant', loggedIn.restaurant.id);
        currentOwnerId = loggedIn.restaurant.id;
        currentRestaurantId = loggedIn.restaurant.id;
        openDashboard();
    }).catch((err) => {
        showError('loginError', err?.message || 'Invalid credentials. Please try again.');
        console.error(err);
    });
}

function verifyLoginCode(event) { if (event) event.preventDefault(); showLogin(); }
function resendLoginCode() {}
function backToLoginFromVerification() { showLogin(); }

/* ─── FORGOT PASSWORD FLOW ──────────────────────────── */
function handleForgotPassword(event) {
    event.preventDefault();
    clearError('forgotPasswordError');
    clearInfo('resetCodeInfo');
    showError('forgotPasswordError', 'Self-service password reset is not enabled. Please contact your administrator.');
}

function verifyResetCode(event) { if (event) event.preventDefault(); showForgotPassword(); }
function resendResetCode() {}
function completePasswordReset(event) { if (event) event.preventDefault(); showForgotPassword(); }

/* ─── LOGOUT ────────────────────────────────────────── */
function handleLogout() {
    if (!confirm('Are you sure you want to logout?')) return;
    debugLog('[Auth] Logout');

    detachRestaurantListeners();

    appStorage.remove('currentOwner');
    appStorage.remove('currentRestaurant');
    appStorage.remove('ownerToken');
    appStorage.remove('authToken');
    currentOwnerId      = null;
    currentRestaurantId = null;
    pendingSignupData   = null;
    pendingLoginOwner   = null;
    pendingResetOwnerId = null;
    pendingResetEmail   = null;
    orders              = [];
    menuItems           = [];
    feedbacks           = [];

    document.getElementById('dashboard').style.display   = 'none';
    document.getElementById('ownerAuth').style.display   = 'flex';
    document.getElementById('loginIdentifier').value     = '';
    document.getElementById('loginPassword').value       = '';
    // Reset order history data
    if (typeof detachOrderHistoryListener === 'function') detachOrderHistoryListener();
    showLogin();
}

/* ─── DASHBOARD OPEN / INIT ─────────────────────────── */
function openDashboard() {
    document.getElementById('ownerAuth').style.display   = 'none';
    document.getElementById('dashboard').style.display   = 'block';
    loadRestaurantProfile();
    prefillQrBaseUrl();
    initializeDashboard();
    loadAnalytics();
    if (typeof setupOrderHistoryListener === 'function') setupOrderHistoryListener();
    if (typeof setupStaffListener === 'function') setupStaffListener();
    switchTab('orders'); // start on Orders tab
}

function loadRestaurantProfile() {
    if (!hasApiAuth()) return;
    window.ApiClient.request('/api/restaurants/me', { method: 'GET' })
        .then((data) => {
            if (!data?.restaurant) return;
            const name = data.restaurant.name || 'Restaurant';
            document.getElementById('restaurantHeader').textContent = name + ' Dashboard';
            if (typeof populateSettingsFields === 'function') {
                populateSettingsFields(data.restaurant);
            }
        })
        .catch((err) => console.error('[Profile] Failed to load restaurant profile:', err));
}

function loadRestaurantHeader() {
    loadRestaurantProfile();
}

/**
 * Sets up real-time Firebase listeners for orders, menu, and feedbacks.
 * These listeners keep the dashboard in sync automatically.
 */
function initializeDashboard() {
    if (!currentRestaurantId) {
        console.warn('[Dashboard] Missing restaurantId; cannot initialize listeners.');
        return;
    }
    detachRestaurantListeners();
    setupOrdersListener();
    setupMenuListener();
    setupFeedbackListener();
    setupTablesListener();
}

/* ─── ORDERS — REST API + SOCKET.IO ─────────────────── */
function setupOrdersListener() {
    if (!hasApiAuth()) return;
    if (!orderSocket && window.ApiClient?.createSocket) {
        orderSocket = window.ApiClient.createSocket({
            auth: { token: window.ApiClient.getToken() || '' },
        });
        if (orderSocket) {
            const joinRooms = () => {
                orderSocket.emit('join:restaurant', { restaurantId: currentRestaurantId });
                orderSocket.emit('join:owner', { restaurantId: currentRestaurantId });
            };
            orderSocket.on('connect', () => {
                joinRooms();
                fetchOwnerOrders();
            });
            orderSocket.on('order:new', () => {
                fetchOwnerOrders();
                setupTablesListener();
            });
            orderSocket.on('order:statusUpdate', () => {
                fetchOwnerOrders();
                setupTablesListener();
            });
            orderSocket.on('order:paymentUpdate', () => {
                fetchOwnerOrders();
                setupTablesListener();
            });
            orderSocket.on('table:statusUpdate', (payload) => {
                if (payload && payload.tableNumber !== undefined) {
                    const key = String(payload.tableNumber);
                    if (tablesData[key]) {
                        tablesData[key].status = payload.status === 'available' ? 'free' : payload.status;
                        renderTables();
                    }
                }
                setupTablesListener();
                fetchOwnerOrders();
            });
            orderSocket.on('order:itemStatusUpdate', () => fetchOwnerOrders());
        }
    }
    fetchOwnerOrders();
}

function fetchOwnerOrders() {
    if (!hasApiAuth()) return;
    window.ApiClient.request('/api/orders', { method: 'GET' })
        .then((data) => {
            orders = (Array.isArray(data.orders) ? data.orders : []).map((order) =>
                normalizeOrderRecord(order, order._id)
            );
            orders.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            renderOrders();
            renderTables();
            renderBilling();
        })
        .catch((err) => {
            console.error('[Orders] REST load failed:', err);
        });
}

let currentOrderFilter = 'all';
const inFlightOrderActions = new Set();

function setOrderFilter(filter, btnEl) {
    currentOrderFilter = filter || 'all';
    document.querySelectorAll('#ordersFilterBar .nav-tab').forEach(b => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    renderOrders();
}

function updateOrderStatus(orderId, newStatus, buttonEl) {
    if (!hasApiAuth() || !orderId) return;
    const lockKey = `status:${orderId}`;
    if (inFlightOrderActions.has(lockKey)) return;
    inFlightOrderActions.add(lockKey);

    const originalText = buttonEl ? buttonEl.textContent : '';
    if (buttonEl) {
        buttonEl.disabled = true;
        buttonEl.textContent = 'Updating...';
    }

    window.ApiClient.request('/api/orders/' + encodeURIComponent(orderId) + '/status', {
        method: 'PATCH',
        body: { status: newStatus },
    }).then((data) => {
        const index = orders.findIndex((order) => String(order.id) === String(orderId));
        if (index >= 0) orders[index] = normalizeOrderRecord(data.order, data.order._id);
        if (data.table && data.table.tableNumber !== undefined) {
            const key = String(data.table.tableNumber);
            if (tablesData[key]) {
                tablesData[key].status = data.table.status === 'available' ? 'free' : data.table.status;
            }
        }
        if (newStatus === 'cancelled') setupTablesListener();
        renderOrders();
        renderTables();
        renderBilling();
    }).catch((err) => {
        alert(err.message || 'Failed to update order status. Please try again.');
        if (buttonEl) {
            buttonEl.disabled = false;
            buttonEl.textContent = originalText;
        }
    }).finally(() => {
        inFlightOrderActions.delete(lockKey);
    });
}

function confirmOrderItem(orderId, btn)  { updateOrderStatus(orderId, 'confirmed', btn); }
function rejectOrderItem(orderId, btn)   { updateOrderStatus(orderId, 'cancelled', btn); }
function deliverOrderItem(orderId, btn)  { updateOrderStatus(orderId, 'delivered', btn); }

function markAsPaid(orderId, buttonEl) {
    if (!hasApiAuth() || !orderId) return;
    const lockKey = `payment:${orderId}`;
    if (inFlightOrderActions.has(lockKey)) return;
    inFlightOrderActions.add(lockKey);

    const originalText = buttonEl ? buttonEl.textContent : '';
    if (buttonEl) {
        buttonEl.disabled = true;
        buttonEl.textContent = 'Processing...';
    }

    window.ApiClient.request('/api/orders/' + encodeURIComponent(orderId) + '/payment', {
        method: 'PATCH',
        body: { paymentStatus: 'paid' },
    }).then((data) => {
        const index = orders.findIndex((order) => String(order.id) === String(orderId));
        if (index >= 0) orders[index] = normalizeOrderRecord(data.order, data.order._id);
        if (data.table && data.table.tableNumber !== undefined) {
            const key = String(data.table.tableNumber);
            if (tablesData[key]) {
                tablesData[key].status = data.table.status === 'available' ? 'free' : data.table.status;
            }
        }
        setupTablesListener();
        renderOrders();
        renderTables();
        renderBilling();
    }).catch((err) => {
        alert(err.message || 'Failed to update payment status. Please try again.');
        if (buttonEl) {
            buttonEl.disabled = false;
            buttonEl.textContent = originalText;
        }
    }).finally(() => {
        inFlightOrderActions.delete(lockKey);
    });
}

function renderOrders() {
    const container = document.getElementById('orders-container');
    if (!container) return;

    const now = new Date();
    const recentOrders = orders.filter(order => {
        const orderTime = new Date(order.createdAt || Date.now());
        const diffHours = (now - orderTime) / (1000 * 60 * 60);
        return diffHours <= 24;
    });

    const filteredOrders = recentOrders.filter(order => {
        if (currentOrderFilter === 'all') return true;
        if (currentOrderFilter === 'unpaid') {
            return order.paymentStatus !== 'paid' && order.status !== 'cancelled';
        }
        return order.status === currentOrderFilter;
    });

    if (filteredOrders.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No matching orders</h3><p>No orders found for the selected filter in the last 24 hours</p></div>';
        return;
    }

    container.innerHTML = filteredOrders.map(order => {
        const status = order.status || 'pending';
        const isPaid = order.paymentStatus === 'paid';
        const statusClass = 'status-' + status;
        const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
        const tableLabel = extractTableNumber(order.tableNumber) || '-';
        const createdAt = new Date(order.createdAt || Date.now());
        const safeId = escapeHTML(order.id);

        const actionButtons = [];
        if (status === 'pending') {
            actionButtons.push(`<button class="btn btn-confirm" onclick="confirmOrderItem('${safeId}', this)">Confirm</button>`);
            actionButtons.push(`<button class="btn btn-cancel" onclick="rejectOrderItem('${safeId}', this)">Reject</button>`);
        } else if (status === 'confirmed' || status === 'preparing' || status === 'ready' || status === 'served') {
            actionButtons.push(`<button class="btn btn-deliver" onclick="deliverOrderItem('${safeId}', this)">Deliver</button>`);
        }

        if (status === 'delivered' && !isPaid) {
            actionButtons.push(`<button class="btn btn-pay" onclick="markAsPaid('${safeId}', this)">Paid</button>`);
        }

        return `
        <div class="order-card">
            <div class="order-header">
                <span class="order-id">${order.id ? escapeHTML(order.id.slice(-8).toUpperCase()) : 'ORDER'}</span>
                <span class="table-badge">Table ${escapeHTML(tableLabel)}</span>
            </div>
            <div class="order-items">
                ${(order.items || []).map(i => `
                    <div class="order-item">
                        <strong>${escapeHTML(i.name)}</strong> &times; ${i.quantity} = &#8377;${i.price * i.quantity}
                    </div>`).join('')}
            </div>
            ${order.note ? `<p style="font-size:13px;color:#888;margin:8px 0;">Note: ${escapeHTML(order.note)}</p>` : ''}
            <div class="order-time">${createdAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0;">
                <span class="status-badge ${statusClass}">${statusLabel}</span>
                <span class="payment-status ${isPaid ? 'payment-paid' : 'payment-unpaid'}">${isPaid ? 'Paid' : 'Unpaid'}</span>
            </div>
            <div class="order-actions" style="display:flex;gap:8px;flex-wrap:wrap;">
                ${actionButtons.join('')}
            </div>
        </div>`;
    }).join('');
}

/* ─── TABLES — FIREBASE-BACKED CRUD ─────────────────── */
/**
 * Tables are stored in Firebase under tables/{restaurantId}.
 * Status is derived from live orders:
 *   occupied  = any pending/confirmed order
 *   delivered = delivered but unpaid orders
 *   free      = no unpaid orders
 * Owners can add/delete tables via the UI.
 */
function setupTablesListener() {
    if (!hasApiAuth()) return;
    window.ApiClient.request('/api/tables', { method: 'GET' })
        .then((data) => {
            tablesData = {};
            (Array.isArray(data.tables) ? data.tables : [])
                .filter((table) => table.status !== 'inactive')
                .forEach((table) => {
                    tablesData[String(table.tableNumber)] = {
                        ...table,
                        id: table._id,
                        status: table.status === 'available' ? 'free' : table.status,
                    };
                });
            renderTables();
        })
        .catch((err) => {
            console.error('[Tables] REST load failed:', err);
        });
}

function addTable() {
    const input = document.getElementById('newTableNumber');
    const tableNumber = (input ? input.value.trim() : '').replace(/\D/g, '');

    if (!tableNumber) {
        alert('Please enter a valid table number');
        return;
    }

    if (tablesData[tableNumber]) {
        alert('Table ' + tableNumber + ' already exists');
        return;
    }

    if (!hasApiAuth()) return;
    window.ApiClient.request('/api/tables', {
        method: 'POST',
        body: { tableNumber: Number(tableNumber), capacity: 4, section: 'main' },
    })
        .then(() => {
            if (input) input.value = '';
            debugLog('[Tables] Added table', tableNumber);
            setupTablesListener();
        })
        .catch(err => {
            console.error('Failed to add table:', err);
            alert(err?.message || 'Failed to add table. Please try again.');
        });
}

function deleteTable(tableNumber) {
    if (!confirm('Delete Table ' + tableNumber + '?')) return;
    const table = tablesData[String(tableNumber)];
    if (!hasApiAuth() || !table?.id) return;

    window.ApiClient.request('/api/tables/' + encodeURIComponent(table.id), { method: 'DELETE' })
        .then(() => {
            debugLog('[Tables] Deleted table', tableNumber);
            setupTablesListener();
        })
        .catch(err => {
            console.error('Failed to delete table:', err);
            alert(err?.message || 'Failed to delete table. Please try again.');
        });
}

function markTableFree(tableNumber) {
    if (!tableNumber) return;
    const table = tablesData[String(tableNumber)];
    if (!hasApiAuth() || !table?.id) return;
    window.ApiClient.request('/api/tables/' + encodeURIComponent(table.id), {
        method: 'PATCH',
        body: { status: 'available' },
    }).catch(err => console.error('Failed to update table status:', err));
}

function renderTables() {
    const container = document.getElementById('tables-container');
    if (!container) return;

    // Derive status from recent orders only (same 24-hour window as renderOrders)
    // Without this filter, old orders that were never marked 'paid' would
    // permanently show their table as occupied — this was the root cause of
    // Table 2 and Table 5 being stuck as "occupied".
    const now = new Date();
    const orderDerivedStatus = {};
    orders.forEach(order => {
        const t = extractTableNumber(order.tableNumber);
        if (!t) return;

        const status = order.status || 'pending';
        if (order.paymentStatus === 'paid' || status === 'paid' || status === 'cancelled') return;

        const orderTime = new Date(order.createdAt || 0);
        const diffHours = (now - orderTime) / (1000 * 60 * 60);
        if (diffHours > 24) return;

        orderDerivedStatus[t] = 'occupied';
    });

    // Merge MongoDB table status with active order-derived status
    const tableNumbers = Object.keys(tablesData).sort((a, b) => Number(a) - Number(b));

    if (tableNumbers.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No tables</h3><p>Add tables using the form above</p></div>';
        return;
    }

    container.innerHTML = tableNumbers.map(num => {
        const isOccupied = orderDerivedStatus[num] === 'occupied' || tablesData[num]?.status === 'occupied';
        const status = isOccupied ? 'occupied' : 'free';
        return `
        <div class="table-card ${status}">
            <div class="table-number">Table ${num}</div>
            <span class="table-status ${status}">
                ${isOccupied ? 'Occupied' : 'Available'}
            </span>
            <button class="btn-delete-table" onclick="deleteTable('${num}')" title="Delete Table ${num}">&#128465;</button>
        </div>`;
    }).join('');
}

/* ─── BILLING ────────────────────────────────────────── */
/**
 * Bill status comes directly from order.status in Firebase.
 * Marking "paid" updates order.status to 'paid' — persists across refreshes.
 */
function renderBilling() {
    const container = document.getElementById('billing-container');
    if (!container) return;

    const billableOrders = orders.filter(o => o.status !== 'cancelled');

    if (billableOrders.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No bills yet</h3><p>Orders will appear here for billing</p></div>';
        return;
    }

    container.innerHTML = billableOrders.map(order => {
        const totals      = getOrderTotals(order);
        const isPaid      = order.paymentStatus === 'paid';
        const createdAt   = new Date(order.createdAt || Date.now()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
        const tableLabel  = extractTableNumber(order.tableNumber) || '-';
        const safeId      = escapeHTML(order.id);

        return `
        <div class="bill-card">
            <div class="bill-header">
                <div>
                    <strong>Order: ${order.id ? escapeHTML(order.id.slice(-8).toUpperCase()) : ''}</strong><br>
                    <span style="font-size:13px;color:#666;">Table ${escapeHTML(tableLabel)} &bull; ${createdAt}</span>
                </div>
                <span class="payment-status ${isPaid ? 'payment-paid' : 'payment-unpaid'}">
                    ${isPaid ? 'Paid' : 'Unpaid'}
                </span>
            </div>
            <div class="bill-details">
                <div class="bill-row"><span>Subtotal:</span><span>&#8377;${totals.subtotal}</span></div>
                <div class="bill-row"><span>Tax (5%):</span><span>&#8377;${totals.tax}</span></div>
                <div class="bill-row total"><span>Grand Total:</span><span>&#8377;${totals.total}</span></div>
            </div>
            <div class="bill-actions">
                <button class="btn btn-pay" onclick="markAsPaid('${safeId}', this)" ${isPaid || order.status !== 'delivered' ? 'disabled' : ''}>
                    ${isPaid ? 'Paid' : (order.status === 'delivered' ? 'Mark as Paid' : 'Deliver First')}
                </button>
                <button class="btn btn-view" onclick="viewBill('${safeId}')">View Bill</button>
                <button class="btn btn-print" onclick="printBill('${safeId}')">&#129534; Print Bill</button>
            </div>
        </div>`;
    }).join('');
}

function viewBill(orderId) {
    const order = orders.find(o => String(o.id) === String(orderId));
    if (!order) return;
    const totals = getOrderTotals(order);
    const payLabel = (order.paymentStatus || 'unpaid').toUpperCase();
    alert(
        'BILL DETAILS\n' +
        '\u2501'.repeat(22) + '\n' +
        'Order: '   + (order.id || '').slice(-8).toUpperCase() + '\n' +
        'Table: '   + (extractTableNumber(order.tableNumber) || '-') + '\n' +
        'Time: '    + new Date(order.createdAt || Date.now()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) + '\n\n' +
        'ITEMS:\n'  + (order.items || []).map(i => i.name + ' x' + i.quantity + ' = \u20B9' + i.price * i.quantity).join('\n') + '\n\n' +
        'Subtotal: \u20B9' + totals.subtotal + '\n' +
        'Tax (5%): \u20B9' + totals.tax + '\n' +
        '\u2501'.repeat(22) + '\n' +
        'GRAND TOTAL: \u20B9' + totals.total + '\n' +
        'Order Status: ' + (order.status || 'pending').toUpperCase() + '\n' +
        'Payment Status: ' + payLabel
    );
}

function printBill(orderId) {
    const order = orders.find(o => o.id === orderId);
    if (!order) {
        alert('Order not found');
        return;
    }

    const totals = getOrderTotals(order);
    const tableLabel = extractTableNumber(order.tableNumber) || '-';
    const dateStr = new Date(order.createdAt || Date.now()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    const restaurantName = document.getElementById('restaurantHeader')?.textContent?.replace(' Dashboard', '') || 'Restaurant';

    let itemsHTML = '';
    (order.items || []).forEach(item => {
        const qty = Number(item.quantity) || 1;
        const price = Number(item.price) || 0;
        const itemTotal = qty * price;
        itemsHTML += '<tr><td>' + item.name + '</td><td>' + qty + '</td><td>\u20B9' + price + '</td><td>\u20B9' + itemTotal + '</td></tr>';
    });

    const billHTML = '<!DOCTYPE html><html><head><title>Bill - ' + restaurantName + '</title>' +
        '<style>' +
        'body{font-family:"Segoe UI",Arial,sans-serif;padding:30px;max-width:500px;margin:0 auto;color:#333;}' +
        'h2{text-align:center;margin-bottom:5px;color:#ff6b35;}' +
        '.subtitle{text-align:center;color:#666;margin-bottom:20px;font-size:14px;}' +
        '.info{margin-bottom:15px;font-size:14px;line-height:1.8;}' +
        '.info strong{color:#333;}' +
        'table{width:100%;border-collapse:collapse;margin:15px 0;}' +
        'th{background:#ff6b35;color:white;padding:10px 8px;text-align:center;font-size:13px;}' +
        'td{border-bottom:1px solid #eee;padding:10px 8px;text-align:center;font-size:13px;}' +
        'tr:last-child td{border-bottom:none;}' +
        '.totals{border-top:2px solid #ff6b35;margin-top:10px;padding-top:10px;}' +
        '.totals .row{display:flex;justify-content:space-between;padding:5px 0;font-size:14px;}' +
        '.totals .grand{font-size:18px;font-weight:bold;color:#ff6b35;border-top:2px solid #333;margin-top:8px;padding-top:10px;}' +
        '.footer{text-align:center;margin-top:25px;padding-top:15px;border-top:1px dashed #ccc;color:#666;font-size:13px;}' +
        '.status{text-align:center;margin-top:10px;padding:6px 16px;border-radius:20px;display:inline-block;font-size:12px;font-weight:600;}' +
        '.status-paid{background:#d4edda;color:#155724;}' +
        '.status-unpaid{background:#f8d7da;color:#721c24;}' +
        '@media print{body{padding:10px;}}' +
        '</style></head><body>' +
        '<h2>' + restaurantName + '</h2>' +
        '<p class="subtitle">Tax Invoice</p>' +
        '<div class="info">' +
        '<strong>Table:</strong> ' + tableLabel + '<br>' +
        '<strong>Order ID:</strong> ' + (order.id ? order.id.slice(-8).toUpperCase() : '-') + '<br>' +
        '<strong>Date:</strong> ' + dateStr +
        '</div>' +
        '<table><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>' +
        itemsHTML +
        '</table>' +
        '<div class="totals">' +
        '<div class="row"><span>Subtotal:</span><span>\u20B9' + totals.subtotal + '</span></div>' +
        '<div class="row"><span>Tax (5%):</span><span>\u20B9' + totals.tax + '</span></div>' +
        '<div class="row grand"><span>Grand Total:</span><span>\u20B9' + totals.total + '</span></div>' +
        '</div>' +
        '<div style="text-align:center;margin-top:15px;">' +
        '<span class="status ' + (order.paymentStatus === 'paid' ? 'status-paid' : 'status-unpaid') + '">' +
        (order.paymentStatus === 'paid' ? 'PAID' : 'UNPAID') + '</span></div>' +
        '<div class="footer">Thank You! Visit Again \uD83D\uDE0A</div>' +
        '</body></html>';

    const printWindow = window.open('', '', 'width=800,height=600');
    if (!printWindow) {
        alert('Pop-up blocked! Please allow pop-ups for this site to print bills.');
        return;
    }
    printWindow.document.write(billHTML);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => { printWindow.print(); }, 300);
}

/* ─── MENU — REST API ───────────────────────────────── */
function setupMenuListener() {
    if (!hasApiAuth()) return;
    window.ApiClient.request('/api/menu/owner', { method: 'GET' })
        .then((data) => {
            menuItems = normalizeMenuItems(Array.isArray(data.items) ? data.items : []);
            renderMenu();
        })
        .catch((err) => {
            console.error('[Menu] REST load failed:', err);
        });
}

function normalizeMenuItems(items) {
    if (!Array.isArray(items)) return [];
    return items
        .filter(item => item && item.name && item.price !== undefined && item.price !== null)
        .map(item => ({
            ...item,
            id: item.id ?? item._id ?? null,
            price: Number(item.price) || 0,
            category:  item.category  || 'Main Course',
            type:      item.type      || 'veg',
            image:     item.image     || DEFAULT_IMAGE,
            available: typeof item.available === 'boolean' ? item.available : true
        }))
        .filter(item => item.name && item.price >= 0);
}

function saveMenu() {
    return Promise.resolve(menuItems);
}

async function persistMenuCreate(item) {
    if (!hasApiAuth()) return saveMenu();
    const data = await window.ApiClient.request('/api/menu', {
        method: 'POST',
        body: {
            name: item.name,
            price: item.price,
            category: item.category,
            type: item.type,
            image: item.image,
            available: item.available,
        },
    });
    return data.item;
}

async function persistMenuUpdate(item) {
    if (!hasApiAuth()) return saveMenu();
    if (!item?._id && !String(item?.id || '').match(/^[a-f\d]{24}$/i)) {
        throw new Error('This item is not backed by MongoDB yet.');
    }
    const itemId = item._id || item.id;
    return window.ApiClient.request('/api/menu/' + encodeURIComponent(itemId), {
        method: 'PUT',
        body: {
            name: item.name,
            price: item.price,
            category: item.category,
            type: item.type,
            image: item.image,
            available: item.available,
        },
    });
}

async function persistMenuDelete(item) {
    if (!hasApiAuth()) return saveMenu();
    const itemId = item._id || item.id;
    if (!itemId || !String(itemId).match(/^[a-f\d]{24}$/i)) {
        throw new Error('This item is not backed by MongoDB.');
    }
    return window.ApiClient.request('/api/menu/' + encodeURIComponent(itemId), {
        method: 'DELETE',
    });
}

async function addMenuItem(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();

    if (pendingImagePromise) {
        await pendingImagePromise.catch(() => {});
    }

    const name     = document.getElementById('itemName').value.trim();
    const price    = parseFloat(document.getElementById('itemPrice').value);
    const category = document.getElementById('itemCategory').value;
    const type     = document.querySelector('input[name="itemType"]:checked')?.value || 'veg';
    const imagePreview = document.getElementById('imagePreview');
    const uploadedImage = imagePreview?.classList.contains('show') ? imagePreview.src : '';
    const submitBtn = document.querySelector('#addMenuForm button[type="submit"]');

    if (!name)                        { alert('Please enter item name'); return; }
    if (isNaN(price) || price < 0)    { alert('Please enter a valid price'); return; }
    if (!category)                    { alert('Please select a category'); return; }

    const draftItem = {
        id:        'tmp-' + Date.now(),
        name:      name,
        price:     price,
        category:  category,
        type:      type,
        image:     uploadedImage || '',
        available: true
    };

    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Adding...'; }

    const persistPromise = hasApiAuth()
        ? persistMenuCreate(draftItem).then((created) => {
            if (created) {
                menuItems.push({ ...draftItem, ...created, id: created._id, image: created.image || DEFAULT_IMAGE });
            }
            setupMenuListener();
        })
        : saveMenu();

    persistPromise.then(() => {
        const form = document.getElementById('addMenuForm');
        if (form) form.reset();
        if (imagePreview) { imagePreview.src = ''; imagePreview.classList.remove('show'); }
        renderMenu();
        alert('Menu item added successfully!');
    }).catch(err => {
        console.error('Failed to save menu item:', err);
        alert(err?.message || 'Failed to save menu. Please try again.');
    }).finally(() => {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = '&#10133; Add Item'; }
    });
}

function toggleAvailability(itemId) {
    const item = menuItems.find(i => String(i.id) === String(itemId));
    if (!item) return;
    item.available = !item.available;
    renderMenu();
    const persistPromise = hasApiAuth()
        ? persistMenuUpdate(item)
        : saveMenu();
    persistPromise.catch(err => {
        item.available = !item.available;
        renderMenu();
        console.error('Failed to update item availability:', err);
        alert('Failed to update menu. Please try again.');
    });
}

function openEditModal(itemId) {
    editingItemId = itemId;
    const item = menuItems.find(i => String(i.id) === String(itemId));
    if (!item) return;
    document.getElementById('editItemName').value     = item.name;
    document.getElementById('editItemPrice').value    = item.price;
    document.getElementById('editItemCategory').value = item.category || 'Main Course';
    (item.type === 'veg'
        ? document.getElementById('editTypeVeg')
        : document.getElementById('editTypeNonVeg')
    ).checked = true;
    document.getElementById('editModal').classList.add('active');
}

function closeEditModal() { editingItemId = null; document.getElementById('editModal').classList.remove('active'); }

function saveEdit() {
    const name     = document.getElementById('editItemName').value.trim();
    const price    = parseFloat(document.getElementById('editItemPrice').value);
    const category = document.getElementById('editItemCategory').value;
    const type     = document.querySelector('input[name="editItemType"]:checked')?.value || 'veg';

    if (!name)                        { alert('Please enter item name'); return; }
    if (isNaN(price) || price < 0)    { alert('Please enter a valid price'); return; }

    const item = menuItems.find(i => String(i.id) === String(editingItemId));
    if (item) { item.name = name; item.price = price; item.category = category; item.type = type; }

    const persistPromise = hasApiAuth()
        ? persistMenuUpdate(item)
        : saveMenu();

    persistPromise.then(() => {
        closeEditModal();
        renderMenu();
        alert('Menu item updated successfully!');
    }).catch(err => {
        console.error('Failed to update menu item:', err);
        alert('Failed to save menu. Please try again.');
    });
}

function deleteMenuItem(itemId) {
    const item = menuItems.find(i => String(i.id) === String(itemId));
    if (!confirm('Delete "' + (item?.name || 'item') + '"?')) return;
    const prevItems = [...menuItems];
    menuItems = menuItems.filter(i => String(i.id) !== String(itemId));
    renderMenu();
    const persistPromise = hasApiAuth()
        ? persistMenuDelete(item)
        : saveMenu();
    persistPromise.then(() => {
        alert('Menu item deleted.');
    }).catch(err => {
        menuItems = prevItems;
        renderMenu();
        console.error('Failed to delete menu item:', err);
        alert('Failed to save menu. Please try again.');
    });
}

function changeImage(itemId) {
    changingImageItemId = itemId;
    document.getElementById('changeImageInput').click();
}

function handleImageChange(event) {
    const file = event.target.files[0];
    if (!file) return;
    compressImageFile(file).then((dataUrl) => {
        const item = menuItems.find(i => String(i.id) === String(changingImageItemId));
        if (item) {
            item.image = dataUrl;
            const persistPromise = hasApiAuth()
                ? persistMenuUpdate(item)
                : saveMenu();
            persistPromise.then(() => {
                renderMenu();
            }).catch(err => {
                console.error('Failed to update menu image:', err);
                alert(err?.message || 'Failed to save menu image. Please try again.');
            });
        }
        event.target.value = '';
        changingImageItemId = null;
    }).catch(() => {
        event.target.value = '';
        changingImageItemId = null;
    });
}

function renderMenu() {
    const container = document.getElementById('menu-items-container');
    if (!container) return;

    if (menuItems.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No menu items</h3><p>Add items above to get started</p></div>';
        return;
    }

    container.innerHTML = menuItems.map(item => `
        <div class="menu-item-card ${!item.available ? 'unavailable' : ''}">
            <img src="${item.image || DEFAULT_IMAGE}" alt="${item.name}" class="menu-item-image">
            <div class="menu-item-details">
                <div class="menu-item-name">${item.name}</div>
                <div class="menu-item-category">${item.category || 'Main Course'}</div>
                <span class="menu-item-type type-${item.type || 'veg'}">
                    ${(item.type || 'veg') === 'veg' ? 'Veg' : 'Non-Veg'}
                </span>
            </div>
            <div class="menu-item-price">&#8377;${item.price}</div>
            <div class="availability-toggle">
                <div class="toggle-switch ${item.available ? 'active' : ''}"
                     onclick="toggleAvailability('${escapeHTML(item.id)}')">
                    <div class="toggle-switch-slider"></div>
                </div>
                <span style="font-size:13px;color:${item.available ? '#28a745' : '#dc3545'};font-weight:600;">
                    ${item.available ? 'Available' : 'Unavailable'}
                </span>
            </div>
            <div class="menu-item-actions">
                <button class="btn-edit"         onclick="openEditModal('${escapeHTML(item.id)}')">Edit</button>
                <button class="btn-change-image" onclick="changeImage('${escapeHTML(item.id)}')">Change Image</button>
                <button class="btn-delete"       onclick="deleteMenuItem('${escapeHTML(item.id)}')">Delete</button>
            </div>
        </div>`).join('');
}

/* ─── REVIEWS — REST API ────────────────────────────── */
function setupFeedbackListener() {
    if (!hasApiAuth()) return;
    window.ApiClient.request('/api/reviews', { method: 'GET' })
        .then((data) => {
            const list = Array.isArray(data.reviews) ? data.reviews : [];
            feedbacks = list.map((fb) => normalizeFeedbackRecord(fb, fb._id || fb.id));
            feedbacks.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            renderReviews();
        })
        .catch((err) => {
            console.error('[Reviews] REST load failed:', err);
        });
}

function toggleReviewVisibility(reviewId, nextStatus) {
    if (!hasApiAuth() || !reviewId) return;
    window.ApiClient.request('/api/reviews/' + encodeURIComponent(reviewId) + '/status', {
        method: 'PATCH',
        body: { status: nextStatus }
    })
        .then(() => setupFeedbackListener())
        .catch((err) => {
            alert(err?.message || 'Failed to update review visibility.');
        });
}

function renderReviews() {
    const container = document.getElementById('reviews-container');
    if (!container) return;

    if (feedbacks.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No reviews yet</h3><p>Customer reviews will appear here in real time</p></div>';
        return;
    }

    const visibleFeedbacks = feedbacks.filter(f => f.status !== 'hidden');
    const ratingSource = visibleFeedbacks.length > 0 ? visibleFeedbacks : feedbacks;
    const avgRating = ratingSource.reduce((s, f) => s + (Number(f.rating) || 0), 0) / ratingSource.length;
    const canModerate = hasApiAuth();

    container.innerHTML = `
        <div style="background:white;border-radius:12px;padding:20px;margin-bottom:20px;box-shadow:0 2px 10px rgba(0,0,0,.08);text-align:center;">
            <div style="font-size:36px;font-weight:700;color:#ff6b35;">${avgRating.toFixed(1)}</div>
            <div style="font-size:22px;color:#f7b731;">${'&#9733;'.repeat(Math.round(avgRating))}${'&#9734;'.repeat(5 - Math.round(avgRating))}</div>
            <div style="color:#666;margin-top:4px;">Average rating from ${ratingSource.length} review${ratingSource.length !== 1 ? 's' : ''}</div>
        </div>
        ${feedbacks.map(fb => {
            const isHidden = fb.status === 'hidden';
            const nextStatus = isHidden ? 'visible' : 'hidden';
            const safeName = escapeHTML(fb.name || 'Anonymous');
            const safeMsg  = fb.message ? escapeHTML(fb.message) : '';
            const safeTable = escapeHTML(fb.tableNumber || 'N/A');
            return `
        <div class="order-card" style="margin-bottom:15px;${isHidden ? 'opacity:0.6;' : ''}">
            <div class="order-header">
                <span style="font-weight:600;color:#333;">${safeName}${isHidden ? ' <small style="color:#e74c3c;">(Hidden)</small>' : ''}</span>
                <span class="table-badge">Table ${safeTable}</span>
            </div>
            <div style="font-size:20px;color:#f7b731;margin:8px 0;">
                ${'&#9733;'.repeat(Number(fb.rating) || 0)}${'&#9734;'.repeat(5 - (Number(fb.rating) || 0))}
            </div>
            ${safeMsg ? `<p style="color:#555;font-size:14px;margin:8px 0;">"${safeMsg}"</p>` : ''}
            <div class="order-time" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;">
                <span>
                    ${fb.orderId ? 'Order: ' + escapeHTML(String(fb.orderId).slice(-8).toUpperCase()) + ' &bull; ' : ''}
                    ${new Date(fb.createdAt || Date.now()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
                ${canModerate ? `<button class="btn-cancel" style="padding:4px 10px;font-size:12px;" onclick="toggleReviewVisibility('${escapeHTML(fb.id)}', '${nextStatus}')">${isHidden ? 'Show' : 'Hide'}</button>` : ''}
            </div>
        </div>`;
        }).join('')}`;
}

/* ─── SETTINGS ──────────────────────────────────────── */
function populateSettingsFields(d) {
    if (!d) return;
    document.getElementById('settingsRestaurantName').value = d.name || '';
    document.getElementById('settingsOwnerEmail').value     = d.email       || '';
    document.getElementById('settingsOwnerPhoneNumber').value = d.phone    || '';
    document.getElementById('settingsOwnerContact').value   = d.email || d.phone || '';
    const codeEl = document.getElementById('settingsOwnerCountryCode');
    if (codeEl) codeEl.value = d.countryCode || '+91';
}

function loadSettingsForm() {
    if (!hasApiAuth()) return;
    window.ApiClient.request('/api/restaurants/me', { method: 'GET' })
        .then((data) => {
            if (data && data.restaurant) {
                populateSettingsFields(data.restaurant);
            }
        })
        .catch((err) => console.error('[Settings] Failed to load settings:', err));
}

function saveSettings() {
    if (!hasApiAuth()) { alert('Session expired. Please log in again.'); return; }

    const name        = document.getElementById('settingsRestaurantName').value.trim();
    const email       = document.getElementById('settingsOwnerEmail').value.trim().toLowerCase();
    const phone       = normalizePhone(document.getElementById('settingsOwnerPhoneNumber').value);
    const countryCode = document.getElementById('settingsOwnerCountryCode').value;

    if (!name || !email || !phone) { alert('Name, email, and phone are required.'); return; }
    if (!isValidEmail(email))      { alert('Please enter a valid email.'); return; }
    if (!isValidPhone(phone, countryCode)) { alert('Please enter a valid phone number.'); return; }

    window.ApiClient.request('/api/restaurants/me', {
        method: 'PUT',
        body: { name, phone, countryCode }
    })
        .then(() => {
            document.getElementById('settingsOwnerContact').value = email || phone;
            document.getElementById('settingsOwnerPassword').value  = '';
            loadRestaurantHeader();
            alert('Settings saved successfully!');
        })
        .catch((err) => {
            alert(err?.message || 'Failed to save settings. Please try again.');
            console.error(err);
        });
}

/* ─── QR CODE GENERATION ────────────────────────────── */
function isLocalHost(hostname) {
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

function getCustomerSiteBaseUrl() {
    const saved = (appStorage.get('qrCustomerBaseUrl') || '').trim();
    if (saved) {
        try { return new URL(saved).origin; } catch (e) { /* fall through */ }
    }
    return window.location.origin;
}

function saveQrBaseUrl() {
    const input = document.getElementById('qrBaseUrlInput');
    if (!input) return;
    const raw = input.value.trim().replace(/\/+$/, '');
    if (!raw) { alert('Please enter a URL before saving.'); return; }
    try {
        const origin = new URL(raw).origin;
        appStorage.set('qrCustomerBaseUrl', origin);
        input.value = origin;
        alert('Customer website URL saved!\nQR codes will now point to:\n' + origin + '/?restaurant=...');
    } catch (e) {
        alert('Invalid URL. Please enter a full URL such as:\nhttps://smart-restaurant-menu.netlify.app');
    }
}

function generateQR() {
    if (!currentRestaurantId) return;

    const isFile  = window.location.protocol === 'file:';
    const isLocal = !isFile && isLocalHost(window.location.hostname);
    let baseUrl;

    if (isFile || isLocal) {
        const saved      = (appStorage.get('qrCustomerBaseUrl') || '').trim();
        const suggestion = saved || 'http://YOUR_PC_IP:5500';
        const entered    = prompt(
            'You are running locally.\n\nEnter the customer website base URL so phones on the same Wi-Fi can open it.\nExample: http://192.168.1.10:5500',
            suggestion
        );
        if (entered === null) return;
        const trimmed = entered.trim().replace(/\/+$/, '');
        if (!trimmed) { alert('No URL entered.'); return; }
        try {
            const parsed = new URL(trimmed);
            baseUrl = parsed.origin;
            if (isLocalHost(parsed.hostname)) {
                alert('Warning: localhost only works on this device.\nUse your PC LAN IP (e.g. 192.168.1.10) for phone scanning.');
            }
        } catch (e) { alert('Invalid URL.'); return; }
        appStorage.set('qrCustomerBaseUrl', baseUrl);
        const inp = document.getElementById('qrBaseUrlInput');
        if (inp) inp.value = baseUrl;
    } else {
        baseUrl = getCustomerSiteBaseUrl();
    }

    const customerUrl   = baseUrl + '/?restaurant=' + encodeURIComponent(currentRestaurantId);
    const primaryQrUrl  = 'https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=20&ecc=M&data=' + encodeURIComponent(customerUrl);
    const fallbackQrUrl = 'https://quickchart.io/qr?size=420&margin=2&ecLevel=M&text=' + encodeURIComponent(customerUrl);

    const qrImage = document.getElementById('qrImage');
    qrImage.dataset.fallbackUsed = '0';
    qrImage.onerror = function () {
        if (qrImage.dataset.fallbackUsed === '1') {
            alert('Unable to load QR image. Please check your internet connection.');
            return;
        }
        qrImage.dataset.fallbackUsed = '1';
        qrImage.src = fallbackQrUrl;
    };
    qrImage.src = primaryQrUrl;
    document.getElementById('customerUrl').textContent = customerUrl;
    document.getElementById('qrDisplay').classList.add('show');
}

function prefillQrBaseUrl() {
    const input = document.getElementById('qrBaseUrlInput');
    if (input) input.value = (appStorage.get('qrCustomerBaseUrl') || '').trim();
}

/* ─── ANALYTICS — REST API ──────────────────────────── */
/**
 * Full analytics dashboard with time filters, Chart.js charts,
 * item performance table with trend arrows, and JSON report export.
 */
let orderSocket          = null;
let revenueChartInstance = null;
let itemChartInstance    = null;
let analyticsAllOrders   = [];
let analyticsFilterDays  = 7;

function onAnalyticsFilterChange() {
    var sel = document.getElementById('analyticsTimeFilter');
    analyticsFilterDays = sel ? parseInt(sel.value, 10) || 7 : 7;
    processAnalytics();
}

function loadAnalytics() {
    if (!hasApiAuth()) return;
    var loadingEl = document.getElementById('analyticsLoading');
    var contentEl = document.getElementById('analyticsContent');
    if (loadingEl) loadingEl.style.display = 'block';
    if (contentEl) contentEl.style.display = 'none';

    window.ApiClient.request('/api/orders/history?limit=200&page=1', { method: 'GET' })
        .then(function (data) {
            var list = Array.isArray(data.orders) ? data.orders : [];
            analyticsAllOrders = list.map(function (o) {
                return normalizeOrderRecord(o, o._id || o.id);
            });
            if (loadingEl) loadingEl.style.display = 'none';
            if (contentEl) contentEl.style.display = 'block';
            processAnalytics();
        })
        .catch(function (err) {
            console.error('[Analytics] REST load failed:', err);
            if (loadingEl) loadingEl.style.display = 'none';
            if (contentEl) contentEl.style.display = 'block';
        });
}

function processAnalytics() {
    var now = new Date();
    var filterMs = analyticsFilterDays * 24 * 60 * 60 * 1000;
    var startDate = new Date(now.getTime() - filterMs);
    var prevStartDate = new Date(startDate.getTime() - filterMs);

    var totalRevenue = 0;
    var totalOrders = 0;
    var totalItems = 0;
    var itemData = {};         // { name: { count, revenue } }
    var prevItemData = {};     // previous period for trend
    var dailyRevenue = {};     // 'YYYY-MM-DD' -> revenue

    analyticsAllOrders.forEach(function (order) {
        if (!order) return;
        var orderDate = new Date(order.createdAt || 0);
        var total = Number(order.total) || 0;

        // Current period
        if (orderDate >= startDate && orderDate <= now) {
            totalOrders++;
            totalRevenue += total;

            var dateKey = orderDate.toISOString().slice(0, 10);
            dailyRevenue[dateKey] = (dailyRevenue[dateKey] || 0) + total;

            (order.items || []).forEach(function (item) {
                if (!item || !item.name) return;
                var qty = Number(item.quantity) || 1;
                var price = Number(item.price) || 0;
                totalItems += qty;
                if (!itemData[item.name]) itemData[item.name] = { count: 0, revenue: 0 };
                itemData[item.name].count += qty;
                itemData[item.name].revenue += price * qty;
            });
        }

        // Previous period (for trend)
        if (orderDate >= prevStartDate && orderDate < startDate) {
            (order.items || []).forEach(function (item) {
                if (!item || !item.name) return;
                var qty = Number(item.quantity) || 1;
                if (!prevItemData[item.name]) prevItemData[item.name] = { count: 0 };
                prevItemData[item.name].count += qty;
            });
        }
    });

    // Top item
    var topItem = '-';
    var topCount = 0;
    for (var name in itemData) {
        if (itemData[name].count > topCount) {
            topCount = itemData[name].count;
            topItem = name;
        }
    }

    var avgOrder = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

    // --- Update summary cards ---
    var el;
    el = document.getElementById('filteredRevenue'); if (el) el.textContent = totalRevenue.toLocaleString('en-IN');
    el = document.getElementById('totalOrders');     if (el) el.textContent = totalOrders;
    el = document.getElementById('totalItems');      if (el) el.textContent = totalItems;
    el = document.getElementById('avgOrderValue');   if (el) el.textContent = avgOrder.toLocaleString('en-IN');
    el = document.getElementById('topItem');         if (el) el.textContent = topItem;

    // --- Empty state ---
    var emptyEl = document.getElementById('analyticsEmptyState');
    var tableEl = document.getElementById('itemStatsTable');
    if (totalOrders === 0) {
        if (emptyEl) emptyEl.style.display = 'block';
        if (tableEl) tableEl.style.display = 'none';
    } else {
        if (emptyEl) emptyEl.style.display = 'none';
        if (tableEl) tableEl.style.display = 'table';
    }

    // --- Revenue chart ---
    renderRevenueChart(dailyRevenue, startDate, now);

    // --- Item chart ---
    renderItemChart(itemData);

    // --- Item stats table ---
    renderItemStatsTable(itemData, prevItemData);

    debugLog('[Analytics] Processed', { totalOrders, totalRevenue, totalItems, topItem, filterDays: analyticsFilterDays });
}

function renderRevenueChart(dailyRevenue, startDate, endDate) {
    var canvas = document.getElementById('revenueChart');
    if (!canvas) return;

    // Build labels and data array
    var labels = [];
    var data = [];
    var d = new Date(startDate);
    while (d <= endDate) {
        var key = d.toISOString().slice(0, 10);
        labels.push(d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }));
        data.push(dailyRevenue[key] || 0);
        d = new Date(d.getTime() + 24 * 60 * 60 * 1000);
    }

    // Limit labels for large ranges
    var step = 1;
    if (labels.length > 30) step = Math.ceil(labels.length / 30);
    var sparseLabels = labels.map(function (l, i) { return i % step === 0 ? l : ''; });

    if (revenueChartInstance) {
        revenueChartInstance.data.labels = sparseLabels;
        revenueChartInstance.data.datasets[0].data = data;
        revenueChartInstance.update();
        return;
    }

    try {
        revenueChartInstance = new Chart(canvas.getContext('2d'), {
            type: 'line',
            data: {
                labels: sparseLabels,
                datasets: [{
                    label: 'Revenue',
                    data: data,
                    borderColor: '#ff6b35',
                    backgroundColor: 'rgba(255,107,53,0.1)',
                    fill: true,
                    tension: 0.35,
                    pointRadius: data.length > 60 ? 0 : 3,
                    pointBackgroundColor: '#ff6b35',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: function (ctx) { return '\u20B9' + (ctx.parsed.y || 0).toLocaleString('en-IN'); }
                        }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        ticks: {
                            callback: function (v) { return '\u20B9' + v.toLocaleString('en-IN'); }
                        },
                        grid: { color: 'rgba(0,0,0,0.05)' }
                    },
                    x: {
                        grid: { display: false }
                    }
                }
            }
        });
    } catch (e) {
        console.error('Revenue chart error:', e);
    }
}

function renderItemChart(itemData) {
    var canvas = document.getElementById('itemChart');
    if (!canvas) return;

    // Sort by count descending, take top 10
    var entries = Object.entries(itemData).sort(function (a, b) { return b[1].count - a[1].count; }).slice(0, 10);
    var labels = entries.map(function (e) { return e[0]; });
    var data = entries.map(function (e) { return e[1].count; });

    var colors = [
        '#ff6b35', '#f7931e', '#28a745', '#17a2b8', '#6f42c1',
        '#fd7e14', '#20c997', '#e83e8c', '#007bff', '#6c757d'
    ];

    if (itemChartInstance) {
        itemChartInstance.data.labels = labels;
        itemChartInstance.data.datasets[0].data = data;
        itemChartInstance.data.datasets[0].backgroundColor = colors.slice(0, data.length);
        itemChartInstance.update();
        return;
    }

    try {
        itemChartInstance = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Orders',
                    data: data,
                    backgroundColor: colors.slice(0, data.length),
                    borderRadius: 6,
                    borderSkipped: false
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        ticks: { stepSize: 1 },
                        grid: { color: 'rgba(0,0,0,0.05)' }
                    },
                    x: {
                        grid: { display: false },
                        ticks: {
                            maxRotation: 45,
                            minRotation: 0,
                            font: { size: 11 }
                        }
                    }
                }
            }
        });
    } catch (e) {
        console.error('Item chart error:', e);
    }
}

function renderItemStatsTable(itemData, prevItemData) {
    var tbody = document.getElementById('itemStatsBody');
    if (!tbody) return;

    var entries = Object.entries(itemData).sort(function (a, b) { return b[1].count - a[1].count; });

    if (entries.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#999;padding:20px;">No items sold in this period</td></tr>';
        return;
    }

    tbody.innerHTML = entries.map(function (entry) {
        var name = entry[0];
        var info = entry[1];
        var prev = (prevItemData[name] && prevItemData[name].count) || 0;
        var trend = '';
        var trendClass = '';

        if (prev === 0 && info.count > 0) {
            trend = 'NEW';
            trendClass = 'trend-up';
        } else if (info.count > prev) {
            trend = '\u2191 Up';
            trendClass = 'trend-up';
        } else if (info.count < prev) {
            trend = '\u2193 Down';
            trendClass = 'trend-down';
        } else {
            trend = '\u2192 Stable';
            trendClass = 'trend-stable';
        }

        return '<tr>' +
            '<td>' + name + '</td>' +
            '<td>' + info.count + '</td>' +
            '<td>' + info.revenue.toLocaleString('en-IN') + '</td>' +
            '<td><span class="' + trendClass + '">' + trend + '</span></td>' +
            '</tr>';
    }).join('');
}

function downloadAnalyticsReport() {
    if (!hasApiAuth()) return;
    var now = new Date();
    var filterMs = analyticsFilterDays * 24 * 60 * 60 * 1000;
    var startDate = new Date(now.getTime() - filterMs);

    var params = new URLSearchParams({
        startDate: startDate.toISOString().slice(0, 10),
        endDate: now.toISOString().slice(0, 10)
    });
    window.ApiClient.request('/api/analytics/export?' + params.toString(), { method: 'GET' })
        .then(function (report) {
            triggerJsonDownload(report, 'analytics-report-' + analyticsFilterDays + 'days-' + now.toISOString().slice(0, 10) + '.json');
        })
        .catch(function (err) {
            console.error('Export error:', err);
            alert('Failed to export report.');
        });
}

function triggerJsonDownload(report, filename) {
    try {
        var blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    } catch (e) {
        console.error('Export error:', e);
        alert('Failed to export report.');
    }
}

/* ─── TAB NAVIGATION ────────────────────────────────── */
function switchTab(tabName) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));

    const section = document.getElementById(tabName + '-section');
    if (section) section.classList.add('active');

    const tab = document.querySelector('.nav-tab[data-tab="' + tabName + '"]');
    if (tab) tab.classList.add('active');

    if (tabName === 'staff' && typeof renderStaff === 'function') {
        renderStaff();
    }
}

/* ─── COUNTRY CODE / PHONE UI ───────────────────────── */
function populateCountryOptions() {
    ['ownerCountryCode','settingsOwnerCountryCode','forgotCountryCode'].forEach(selectId => {
        const sel = document.getElementById(selectId);
        if (!sel || sel.options.length > 0) return;
        COUNTRY_PHONE_DATA.forEach(c => {
            const opt = document.createElement('option');
            opt.value       = c.code;
            opt.textContent = c.flag + ' ' + c.code + ' ' + c.name;
            sel.appendChild(opt);
        });
        sel.value = '+91';
    });
    updateDialCodeBadge();
}

function updateDialCodeBadge() {
    const sel   = document.getElementById('ownerCountryCode');
    const badge = document.getElementById('selectedDialCode');
    if (sel && badge) badge.textContent = sel.value || '+91';
}

/* ─── IMAGE UPLOAD COMPRESSION & PREVIEW (ADD FORM) ─── */
let pendingImagePromise = null;

function compressImageFile(file, maxDim = 640, quality = 0.78) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.onload = (e) => {
            const rawDataUrl = e.target?.result || '';
            const img = new Image();
            img.onload = () => {
                try {
                    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
                    const w = Math.max(1, Math.round(img.width * scale));
                    const h = Math.max(1, Math.round(img.height * scale));
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, w, h);
                    resolve(canvas.toDataURL('image/jpeg', quality));
                } catch (_) {
                    resolve(rawDataUrl);
                }
            };
            img.onerror = () => resolve(rawDataUrl);
            img.src = rawDataUrl;
        };
        reader.readAsDataURL(file);
    });
}

function previewImage(event) {
    const file = event.target.files[0];
    if (!file) return;
    pendingImagePromise = compressImageFile(file).then((compressedUrl) => {
        const preview = document.getElementById('imagePreview');
        if (preview) { preview.src = compressedUrl; preview.classList.add('show'); }
    }).catch((err) => {
        console.error('[Image] Preview failed:', err);
    });
}

/* ─── MODAL CLOSE ON BACKDROP ───────────────────────── */
document.addEventListener('DOMContentLoaded', function () {
    const editModal = document.getElementById('editModal');
    if (editModal) {
        editModal.addEventListener('click', function (e) {
            if (e.target === this) closeEditModal();
        });
    }

    // Country codes
    populateCountryOptions();
    const sel = document.getElementById('ownerCountryCode');
    if (sel) sel.addEventListener('change', updateDialCodeBadge);

    ['signupVerificationCode','loginVerificationCode','resetVerificationCode','ownerPhoneNumber','forgotPhoneNumber','settingsOwnerPhoneNumber'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', function () {
            if (id.includes('VerificationCode')) {
                this.value = this.value.replace(/\D/g,'').slice(0,6);
            } else {
                this.value = this.value.replace(/[^\d\s()+-]/g,'');
            }
        });
    });

    // Check session
    loadApp();
});

/* ─── APP BOOTSTRAP ─────────────────────────────────── */
function loadApp() {
    if (!hasApiAuth()) {
        showAuthScreen();
        return;
    }

    window.ApiClient.request('/api/auth/me', { method: 'GET' })
        .then((data) => {
            const id = data?.restaurant?._id || data?.restaurant?.id || appStorage.get('currentOwner');
            if (!id) {
                showAuthScreen();
                return;
            }
            currentOwnerId = id;
            currentRestaurantId = id;
            appStorage.set('currentOwner', id);
            appStorage.set('currentRestaurant', id);
            openDashboard();
        })
        .catch(() => {
            appStorage.remove('ownerToken');
            appStorage.remove('authToken');
            appStorage.remove('currentOwner');
            appStorage.remove('currentRestaurant');
            showAuthScreen();
        });
}

function showAuthScreen() {
    document.getElementById('ownerAuth').style.display  = 'flex';
    document.getElementById('dashboard').style.display  = 'none';
    debugLog('[Auth] Showing auth screen');
    showLogin();
}

window.showSignup = showSignup;
window.showLogin = showLogin;
window.showForgotPassword = showForgotPassword;
window.handleSignup = handleSignup;
window.verifySignupCode = verifySignupCode;
window.resendSignupCode = resendSignupCode;
window.backToSignupFromVerification = backToSignupFromVerification;
window.handleLogin = handleLogin;
window.verifyLoginCode = verifyLoginCode;
window.resendLoginCode = resendLoginCode;
window.backToLoginFromVerification = backToLoginFromVerification;
window.handleForgotPassword = handleForgotPassword;
window.verifyResetCode = verifyResetCode;
window.resendResetCode = resendResetCode;
window.completePasswordReset = completePasswordReset;
window.handleLogout = handleLogout;
window.switchTab = switchTab;
window.addMenuItem = addMenuItem;
window.previewImage = previewImage;
window.saveQrBaseUrl = saveQrBaseUrl;
window.generateQR = generateQR;
window.saveSettings = saveSettings;
window.toggleAvailability = toggleAvailability;
window.openEditModal = openEditModal;
window.closeEditModal = closeEditModal;
window.saveEdit = saveEdit;
window.deleteMenuItem = deleteMenuItem;
window.changeImage = changeImage;
window.handleImageChange = handleImageChange;
window.confirmOrderItem = confirmOrderItem;
window.rejectOrderItem = rejectOrderItem;
window.deliverOrderItem = deliverOrderItem;
window.setOrderFilter = setOrderFilter;
window.markAsPaid = markAsPaid;
window.viewBill = viewBill;
window.printBill = printBill;
window.addTable = addTable;
window.deleteTable = deleteTable;
window.markTableFree = markTableFree;
window.loadAnalytics = loadAnalytics;
window.onAnalyticsFilterChange = onAnalyticsFilterChange;
window.downloadAnalyticsReport = downloadAnalyticsReport;

