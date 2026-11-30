/*
=======================================================
Smart Restaurant — Order History Module
File: order-history.js
Purpose: Filter and display all past orders by date range.
Data Layer: REST API (/api/orders/history)
=======================================================
*/

/* ─── STATE ─────────────────────────────────────────── */
let orderHistoryData = [];

/* ─── HELPERS ───────────────────────────────────────── */
function hasOHApiAuth() {
    return Boolean(window.ApiClient && window.ApiClient.getToken && window.ApiClient.getToken());
}

function normalizeOHOrder(order, fallbackId) {
    return {
        ...order,
        id: order._id || order.id || fallbackId || '',
        total: Number(order.total ?? order.totalAmount) || 0,
        tableNumber: order.tableNumber || '-',
        createdAt: order.createdAt || new Date().toISOString(),
        items: Array.isArray(order.items) ? order.items : [],
    };
}

function escapeOHHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/* ─── REST API LOADER ───────────────────────────────── */
function setupOrderHistoryListener() {
    if (!hasOHApiAuth()) {
        console.debug('[OrderHistory] Auth token not available yet.');
        return;
    }
    fetchOrderHistoryFromApi();
}

function fetchOrderHistoryFromApi(startDateStr, endDateStr) {
    const params = new URLSearchParams({ limit: '200', page: '1' });
    if (startDateStr) params.set('startDate', startDateStr);
    if (endDateStr) params.set('endDate', endDateStr);

    window.ApiClient.request('/api/orders/history?' + params.toString(), { method: 'GET' })
        .then(data => {
            const list = Array.isArray(data.orders) ? data.orders : [];
            orderHistoryData = list.map(o => normalizeOHOrder(o, o._id));
            orderHistoryData.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

            if (startDateStr && endDateStr) {
                renderOrderHistory(orderHistoryData, startDateStr, endDateStr);
            } else {
                const container = document.getElementById('order-history-results');
                if (orderHistoryData.length > 0) {
                    showAllOrderHistory();
                } else if (container) {
                    container.innerHTML = '<div class="empty-state"><h3>No orders found</h3><p>No orders exist for the selected criteria</p></div>';
                }
            }
        })
        .catch(err => {
            console.error('[OrderHistory] REST load failed:', err);
            const container = document.getElementById('order-history-results');
            if (container) {
                container.innerHTML = '<div class="empty-state"><h3>Unable to load order history</h3><p>Please try again.</p></div>';
            }
        });
}

function detachOrderHistoryListener() {
    orderHistoryData = [];
}

/* ─── SEARCH / FILTER ───────────────────────────────── */
function searchOrderHistory() {
    const startDateStr = document.getElementById('ohStartDate')?.value;
    const endDateStr = document.getElementById('ohEndDate')?.value;
    const errorEl = document.getElementById('ohError');

    // Clear previous error
    if (errorEl) { 
        errorEl.textContent = ''; 
        errorEl.style.display = 'none'; 
    }

    // Task 9: Add a fallback to show all orders if no filter is applied.
    if (!startDateStr && !endDateStr) {
        console.debug('[OrderHistory] No filter applied, displaying all orders.');
        showAllOrderHistory();
        return;
    }

    if (!startDateStr || !endDateStr) {
        if (errorEl) { 
            errorEl.textContent = 'Please select both start and end dates'; 
            errorEl.style.display = 'block'; 
        }
        return;
    }

    const startDate = new Date(startDateStr);
    const endDate = new Date(endDateStr);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
        if (errorEl) { 
            errorEl.textContent = 'Invalid date selected'; 
            errorEl.style.display = 'block'; 
        }
        return;
    }

    // Set start of day for start date and end of day for end date
    startDate.setHours(0, 0, 0, 0);
    endDate.setHours(23, 59, 59, 999);

    if (startDate > endDate) {
        if (errorEl) { 
            errorEl.textContent = 'Start date cannot be after end date'; 
            errorEl.style.display = 'block'; 
        }
        return;
    }

    if (hasOHApiAuth()) {
        fetchOrderHistoryFromApi(startDateStr, endDateStr);
        return;
    }

    const filtered = orderHistoryData.filter(order => {
        const orderDate = new Date(order.createdAt);
        return orderDate >= startDate && orderDate <= endDate;
    });

    console.debug(`[OrderHistory] Filtering from ${startDateStr} to ${endDateStr}. Found ${filtered.length} orders.`);
    renderOrderHistory(filtered, startDateStr, endDateStr);
}

function clearOrderHistoryFilter() {
    const startEl = document.getElementById('ohStartDate');
    const endEl = document.getElementById('ohEndDate');
    const errorEl = document.getElementById('ohError');

    if (startEl) startEl.value = '';
    if (endEl) endEl.value = '';
    if (errorEl) { 
        errorEl.textContent = ''; 
        errorEl.style.display = 'none'; 
    }
    
    if (hasOHApiAuth()) {
        fetchOrderHistoryFromApi();
        return;
    }
    // Fallback to show all when cleared
    showAllOrderHistory();
}

function showAllOrderHistory() {
    console.debug('[OrderHistory] Rendering all order history.');
    renderOrderHistory(orderHistoryData, 'All Time', 'Present');
}

/* ─── RENDER ────────────────────────────────────────── */
function renderOrderHistory(orders, startLabel, endLabel) {
    const container = document.getElementById('order-history-results');
    if (!container) return;

    if (!orders || orders.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No orders found</h3><p>No orders exist for the selected criteria</p></div>';
        return;
    }

    // Summary
    let totalRevenue = 0;
    let totalItems = 0;
    orders.forEach(o => {
        totalRevenue += Number(o.total) || 0;
        (o.items || []).forEach(i => { totalItems += Number(i.quantity) || 1; });
    });

    const summaryHTML = `
    <div class="oh-summary">
        <div class="oh-summary-card">
            <span class="oh-summary-label">Orders Found</span>
            <span class="oh-summary-value">${orders.length}</span>
        </div>
        <div class="oh-summary-card">
            <span class="oh-summary-label">Total Revenue</span>
            <span class="oh-summary-value">₹${totalRevenue.toLocaleString('en-IN')}</span>
        </div>
        <div class="oh-summary-card">
            <span class="oh-summary-label">Items Sold</span>
            <span class="oh-summary-value">${totalItems}</span>
        </div>
        <div class="oh-summary-card">
            <span class="oh-summary-label">Avg Order</span>
            <span class="oh-summary-value">₹${orders.length > 0 ? Math.round(totalRevenue / orders.length).toLocaleString('en-IN') : 0}</span>
        </div>
    </div>`;

    const tableRows = orders.map(order => {
        const createdAt = new Date(order.createdAt);
        const dateStr = isNaN(createdAt.getTime()) ? '-' : createdAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
        const tableLabel = escapeOHHtml(order.tableNumber || '-');
        const itemsList = escapeOHHtml((order.items || []).map(i => i.name + ' ×' + (i.quantity || 1)).join(', '));
        const total = Number(order.total) || 0;
        const safeStatus = escapeOHHtml(order.status || 'pending');
        const statusClass = 'oh-status-' + safeStatus;

        return `
        <tr>
            <td><strong>${escapeOHHtml((order.id || '').slice(-8).toUpperCase())}</strong></td>
            <td>${escapeOHHtml(dateStr)}</td>
            <td>Table ${tableLabel}</td>
            <td class="oh-items-cell" title="${itemsList}">${itemsList || '-'}</td>
            <td>₹${total.toLocaleString('en-IN')}</td>
            <td><span class="${statusClass}">${safeStatus.charAt(0).toUpperCase() + safeStatus.slice(1)}</span></td>
        </tr>`;
    }).join('');

    container.innerHTML = summaryHTML + `
    <table class="oh-table">
        <thead>
            <tr>
                <th>Order ID</th>
                <th>Date & Time</th>
                <th>Table</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
            </tr>
        </thead>
        <tbody>${tableRows}</tbody>
    </table>`;
}

/* ─── WINDOW EXPORTS ────────────────────────────────── */
window.setupOrderHistoryListener = setupOrderHistoryListener;
window.detachOrderHistoryListener = detachOrderHistoryListener;
window.searchOrderHistory = searchOrderHistory;
window.clearOrderHistoryFilter = clearOrderHistoryFilter;
window.showAllOrderHistory = showAllOrderHistory;
