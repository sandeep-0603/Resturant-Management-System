const loginSection = document.getElementById('staffLogin');
const queueSection = document.getElementById('staffQueue');
let staffToken = '';
let staffClaims = null;
let socket = null;

function saveStaffSession(token, user) {
    staffToken = token;
    staffClaims = user;
    sessionStorage.setItem('staffToken', token);
    sessionStorage.setItem('authToken', token);
    sessionStorage.setItem('staffUser', JSON.stringify(user));
}

function loadStaffSession() {
    const token = sessionStorage.getItem('staffToken');
    const userText = sessionStorage.getItem('staffUser');
    if (!token || !userText) return false;
    staffToken = token;
    staffClaims = JSON.parse(userText);
    return true;
}

async function loadQueue() {
    const data = await window.ApiClient.request('/api/staff/orders', { method: 'GET' });
    renderQueue(data.orders || []);
}

function renderQueue(orders) {
    const container = document.getElementById('queueContainer');
    if (!orders.length) {
        container.innerHTML = '<div class="order-card"><h3>No department orders</h3><p>Waiting for new orders.</p></div>';
        return;
    }
    container.innerHTML = orders.map((order) => `
        <article class="order-card">
            <h3>Table ${order.tableNumber}</h3>
            <p>Order ${String(order._id).slice(-6)} · ${order.status}</p>
            ${(order.items || []).map((item) => `
                <div class="queue-item">
                    <strong>${item.quantity} × ${item.name}</strong>
                    <div>Status: ${item.status}</div>
                    ${item.specialInstructions ? `<div>Note: ${item.specialInstructions}</div>` : ''}
                    ${renderItemActions(order._id, item)}
                </div>
            `).join('')}
        </article>
    `).join('');
}

function renderItemActions(orderId, item) {
    const role = staffClaims?.role;
    const buttons = [];
    if (['chef', 'cook', 'bartender'].includes(role)) {
        if (item.status === 'pending') buttons.push([`accepted`, 'Accept']);
        if (item.status === 'accepted') buttons.push([`preparing`, 'Preparing']);
        if (item.status === 'preparing') buttons.push([`ready`, 'Ready']);
    }
    if (['waiter', 'host'].includes(role) && item.status === 'ready') {
        buttons.push([`served`, 'Mark Served']);
    }
    return `<div class="item-actions">${buttons.map(([status, label]) =>
        `<button type="button" onclick="updateItemStatus('${orderId}','${item._id}','${status}')">${label}</button>`
    ).join('')}</div>`;
}

window.updateItemStatus = async function (orderId, itemId, status) {
    try {
        await window.ApiClient.request(
            `/api/staff/orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}/status`,
            { method: 'PATCH', body: { status } }
        );
        await loadQueue();
    } catch (err) {
        alert(err.message || 'Unable to update item status.');
    }
};

document.getElementById('staffLoginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const phone = document.getElementById('staffPhone').value.trim();
    const password = document.getElementById('staffPassword').value;
    const error = document.getElementById('staffLoginError');
    error.textContent = '';
    try {
        const data = await window.ApiClient.request('/api/auth/staff/login', {
            method: 'POST',
            body: { phone, password },
        });
        saveStaffSession(data.token, data.user);
        showQueue();
    } catch (err) {
        error.textContent = err.message || 'Login failed.';
    }
});

function showQueue() {
    loginSection.hidden = true;
    queueSection.hidden = false;
    document.getElementById('staffName').textContent = staffClaims?.name || 'Staff';
    document.getElementById('staffMeta').textContent =
        `${staffClaims?.role || 'staff'} · ${staffClaims?.department || 'general'}`;
    loadQueue().catch((err) => alert(err.message));

    if (!socket && window.ApiClient?.createSocket) {
        socket = window.ApiClient.createSocket({
            auth: { token: staffToken },
        });
        if (socket) {
            socket.on('connect', () => {
                socket.emit('join:restaurant', { restaurantId: staffClaims.restaurantId });
                loadQueue().catch(() => {});
            });
            socket.on('order:new', () => loadQueue().catch(() => {}));
            socket.on('order:statusUpdate', () => loadQueue().catch(() => {}));
            socket.on('order:itemStatusUpdate', () => loadQueue().catch(() => {}));
        }
    }
}

document.getElementById('logoutButton').addEventListener('click', () => {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
    sessionStorage.removeItem('staffToken');
    sessionStorage.removeItem('authToken');
    sessionStorage.removeItem('staffUser');
    staffToken = '';
    staffClaims = null;
    queueSection.hidden = true;
    loginSection.hidden = false;
});

if (loadStaffSession()) showQueue();
