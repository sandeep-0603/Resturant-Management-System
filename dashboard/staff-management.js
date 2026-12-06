/* ─── STAFF MANAGEMENT (HR & SALARY RECORDS ONLY) ───────────────────────── */
let staffList = [];

function escapeStaffHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatStaffDate(val) {
    if (!val) return '-';
    const d = new Date(val);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

function toInputDateValue(val) {
    if (!val) return '';
    const d = new Date(val);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
}

function showStaffMessage(msg, isError = false) {
    const okEl = document.getElementById('staffSuccessMsg');
    const errEl = document.getElementById('staffFormError');
    if (isError) {
        if (errEl) {
            errEl.textContent = msg;
            errEl.style.display = 'block';
        }
        if (okEl) okEl.style.display = 'none';
    } else {
        if (errEl) errEl.style.display = 'none';
        if (okEl) {
            okEl.textContent = msg;
            okEl.style.display = 'block';
            setTimeout(() => { okEl.style.display = 'none'; }, 3500);
        }
    }
}

function setupStaffListener() {
    if (!window.ApiClient || !window.ApiClient.getToken || !window.ApiClient.getToken()) return;
    window.ApiClient.request('/api/staff', { method: 'GET' })
        .then((data) => {
            staffList = Array.isArray(data.staff) ? data.staff : [];
            renderStaff();
        })
        .catch((err) => {
            console.error('[Staff] Failed to load staff list:', err);
        });
}

function updateStaffCounts() {
    const el = document.getElementById('staffCounts');
    if (!el) return;
    const total = staffList.length;
    const active = staffList.filter((s) => s.status !== 'inactive').length;
    const paid = staffList.filter((s) => s.salaryStatus === 'paid').length;
    const pending = total - paid;
    el.innerHTML =
        `Total: <strong>${total}</strong> &bull; ` +
        `Active: <strong>${active}</strong> &bull; ` +
        `Salary Paid: <strong>${paid}</strong> &bull; ` +
        `Pending: <strong>${pending}</strong>`;
}

function renderStaff() {
    updateStaffCounts();
    const tbody = document.getElementById('staffTableBody');
    if (!tbody) return;

    const search = (document.getElementById('staffSearchInput')?.value || '').trim().toLowerCase();
    const statusFilter = document.getElementById('staffStatusFilter')?.value || 'all';
    const salaryFilter = document.getElementById('staffSalaryFilter')?.value || 'all';

    const filtered = staffList.filter((member) => {
        if (statusFilter !== 'all' && (member.status || 'active') !== statusFilter) return false;
        if (salaryFilter !== 'all' && (member.salaryStatus || 'pending') !== salaryFilter) return false;
        if (search) {
            const hay = `${member.staffId || ''} ${member.name || ''} ${member.phone || ''} ${member.designation || ''} ${member.address || ''}`.toLowerCase();
            if (!hay.includes(search)) return false;
        }
        return true;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;color:#777;padding:24px;">No staff records found.</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map((member) => {
        const id = escapeStaffHtml(member._id);
        const isInactive = member.status === 'inactive';
        const isSalaryPaid = member.salaryStatus === 'paid';
        const historyCount = Array.isArray(member.salaryHistory) ? member.salaryHistory.length : 0;

        return `
        <tr class="${isInactive ? 'staff-row-inactive' : ''}">
            <td><strong>${escapeStaffHtml(member.staffId || '-')}</strong></td>
            <td>${escapeStaffHtml(member.name || '-')}</td>
            <td>${escapeStaffHtml(member.designation || 'Staff')}</td>
            <td>${escapeStaffHtml(member.phone || '-')}</td>
            <td>${escapeStaffHtml(member.address || '-')}</td>
            <td>${formatStaffDate(member.joiningDate)}</td>
            <td>&#8377;${Number(member.salary || 0).toLocaleString('en-IN')}</td>
            <td>
                <span class="${isSalaryPaid ? 'staff-status-active' : 'staff-status-inactive'}">
                    ${isSalaryPaid ? 'Paid' : 'Pending'}
                </span>
            </td>
            <td>
                <span class="${isInactive ? 'staff-status-inactive' : 'staff-status-active'}">
                    ${isInactive ? 'Inactive' : 'Active'}
                </span>
            </td>
            <td class="staff-actions-cell">
                <button type="button" class="btn-staff-pay" onclick="openSalaryHistoryModal('${id}')" title="Salary History (${historyCount})">&#128176; Salary (${historyCount})</button>
                <button type="button" class="btn-staff-edit" onclick="openStaffEditModal('${id}')" title="Edit Staff">&#9998; Edit</button>
                <button type="button" class="btn-staff-delete" onclick="deleteStaffMember('${id}')" title="Delete Staff">&#128465;</button>
            </td>
        </tr>`;
    }).join('');
}

function addStaffMember() {
    const name = (document.getElementById('staffNameInput')?.value || '').trim();
    if (!name) {
        showStaffMessage('Please enter the staff member full name.', true);
        return;
    }

    const payload = {
        staffId: (document.getElementById('staffIdInput')?.value || '').trim() || undefined,
        name,
        phone: (document.getElementById('staffPhoneInput')?.value || '').trim(),
        designation: (document.getElementById('staffDesignationInput')?.value || '').trim() || 'Staff',
        address: (document.getElementById('staffAddressInput')?.value || '').trim(),
        joiningDate: document.getElementById('staffJoiningDateInput')?.value || undefined,
        salary: Number(document.getElementById('staffSalaryInput')?.value) || 0,
        salaryDay: Number(document.getElementById('staffSalaryDayInput')?.value) || 1,
        salaryStatus: document.getElementById('staffSalaryStatusInput')?.value || 'pending',
    };

    window.ApiClient.request('/api/staff', { method: 'POST', body: payload })
        .then((data) => {
            if (data.staff) staffList.unshift(data.staff);
            ['staffIdInput', 'staffNameInput', 'staffPhoneInput', 'staffDesignationInput', 'staffAddressInput', 'staffJoiningDateInput', 'staffSalaryInput'].forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            const dayEl = document.getElementById('staffSalaryDayInput');
            if (dayEl) dayEl.value = '1';
            const salStatusEl = document.getElementById('staffSalaryStatusInput');
            if (salStatusEl) salStatusEl.value = 'pending';

            showStaffMessage('Staff member added successfully.');
            renderStaff();
        })
        .catch((err) => {
            showStaffMessage(err.message || 'Failed to add staff member.', true);
        });
}

function openStaffEditModal(mongoId) {
    const member = staffList.find((s) => String(s._id) === String(mongoId));
    if (!member) return;

    document.getElementById('editStaffMongoId').value = member._id;
    document.getElementById('editStaffId').value = member.staffId || '';
    document.getElementById('editStaffName').value = member.name || '';
    document.getElementById('editStaffPhone').value = member.phone || '';
    document.getElementById('editStaffDesignation').value = member.designation || '';
    document.getElementById('editStaffAddress').value = member.address || '';
    document.getElementById('editStaffJoiningDate').value = toInputDateValue(member.joiningDate);
    document.getElementById('editStaffSalary').value = Number(member.salary || 0);
    document.getElementById('editStaffSalaryDay').value = Number(member.salaryDay || 1);
    document.getElementById('editStaffSalaryStatus').value = member.salaryStatus || 'pending';
    document.getElementById('editStaffStatus').value = member.status || 'active';

    const modal = document.getElementById('staffEditModal');
    if (modal) modal.style.display = 'flex';
}

function closeStaffEditModal() {
    const modal = document.getElementById('staffEditModal');
    if (modal) modal.style.display = 'none';
}

function saveStaffEdit() {
    const mongoId = document.getElementById('editStaffMongoId')?.value;
    if (!mongoId) return;

    const name = (document.getElementById('editStaffName')?.value || '').trim();
    if (!name) {
        alert('Full Name is required.');
        return;
    }

    const payload = {
        staffId: (document.getElementById('editStaffId')?.value || '').trim(),
        name,
        phone: (document.getElementById('editStaffPhone')?.value || '').trim(),
        designation: (document.getElementById('editStaffDesignation')?.value || '').trim(),
        address: (document.getElementById('editStaffAddress')?.value || '').trim(),
        joiningDate: document.getElementById('editStaffJoiningDate')?.value || undefined,
        salary: Number(document.getElementById('editStaffSalary')?.value) || 0,
        salaryDay: Number(document.getElementById('editStaffSalaryDay')?.value) || 1,
        salaryStatus: document.getElementById('editStaffSalaryStatus')?.value || 'pending',
        status: document.getElementById('editStaffStatus')?.value || 'active',
    };

    window.ApiClient.request('/api/staff/' + encodeURIComponent(mongoId), {
        method: 'PATCH',
        body: payload,
    })
        .then((data) => {
            const idx = staffList.findIndex((s) => String(s._id) === String(mongoId));
            if (idx >= 0 && data.staff) staffList[idx] = data.staff;
            closeStaffEditModal();
            showStaffMessage('Staff details updated.');
            renderStaff();
        })
        .catch((err) => {
            alert(err.message || 'Failed to update staff member.');
        });
}

function openSalaryHistoryModal(mongoId) {
    const member = staffList.find((s) => String(s._id) === String(mongoId));
    if (!member) return;

    document.getElementById('salaryHistoryStaffId').value = member._id;
    document.getElementById('salaryHistoryModalTitle').textContent = `Salary History — ${member.name}`;
    document.getElementById('recordSalaryAmount').value = Number(member.salary || 0);
    document.getElementById('recordSalaryNote').value = '';

    renderSalaryHistoryList(member);
    const modal = document.getElementById('salaryHistoryModal');
    if (modal) modal.style.display = 'flex';
}

function closeSalaryHistoryModal() {
    const modal = document.getElementById('salaryHistoryModal');
    if (modal) modal.style.display = 'none';
}

function renderSalaryHistoryList(member) {
    const listEl = document.getElementById('salaryHistoryList');
    if (!listEl) return;
    const history = Array.isArray(member.salaryHistory) ? member.salaryHistory : [];
    if (history.length === 0) {
        listEl.innerHTML = '<p style="color:#777;font-size:13px;">No salary payments recorded yet.</p>';
        return;
    }
    listEl.innerHTML = history.map((item) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-bottom:1px solid #eee;font-size:13px;">
            <div>
                <strong>&#8377;${Number(item.amount || 0).toLocaleString('en-IN')}</strong>
                ${item.note ? `<span style="color:#666;"> — ${escapeStaffHtml(item.note)}</span>` : ''}
            </div>
            <span style="color:#888;">${formatStaffDate(item.paidAt)}</span>
        </div>
    `).join('');
}

function submitSalaryPayment() {
    const mongoId = document.getElementById('salaryHistoryStaffId')?.value;
    if (!mongoId) return;

    const amount = Number(document.getElementById('recordSalaryAmount')?.value);
    if (isNaN(amount) || amount < 0) {
        alert('Enter a valid salary amount.');
        return;
    }
    const note = (document.getElementById('recordSalaryNote')?.value || '').trim();

    window.ApiClient.request('/api/staff/' + encodeURIComponent(mongoId) + '/salary', {
        method: 'POST',
        body: { amount, note },
    })
        .then((data) => {
            const idx = staffList.findIndex((s) => String(s._id) === String(mongoId));
            if (idx >= 0 && data.staff) {
                staffList[idx] = data.staff;
                renderSalaryHistoryList(data.staff);
            }
            document.getElementById('recordSalaryNote').value = '';
            showStaffMessage('Salary payment recorded.');
            renderStaff();
        })
        .catch((err) => {
            alert(err.message || 'Failed to record salary payment.');
        });
}

function deleteStaffMember(mongoId) {
    if (!confirm('Delete this staff record permanently?')) return;
    window.ApiClient.request('/api/staff/' + encodeURIComponent(mongoId), { method: 'DELETE' })
        .then(() => {
            staffList = staffList.filter((s) => String(s._id) !== String(mongoId));
            showStaffMessage('Staff record deleted.');
            renderStaff();
        })
        .catch((err) => {
            alert(err.message || 'Failed to delete staff member.');
        });
}
