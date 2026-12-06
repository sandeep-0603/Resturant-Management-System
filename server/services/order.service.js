const DEPARTMENT_BY_CATEGORY = {
  'Starters': 'general',
  'Main Course': 'indian',
  'Indian Breads': 'indian',
  'Rice': 'indian',
  'Snacks': 'snacks',
  'Desserts': 'desserts',
  'Drinks': 'beverages',
};

function departmentForCategory(category) {
  return DEPARTMENT_BY_CATEGORY[category] || 'general';
}

const ORDER_STATUSES = ['pending', 'confirmed', 'preparing', 'ready', 'delivered', 'cancelled'];
const PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'];

const STATUS_TRANSITIONS = {
  pending:   ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'ready', 'delivered', 'cancelled'],
  preparing: ['ready', 'delivered', 'cancelled'],
  ready:     ['delivered', 'cancelled'],
  served:    ['delivered', 'cancelled'], // legacy compatibility
  delivered: [],
  paid:      [], // legacy compatibility
  cancelled: [],
};

function canTransition(from, to) {
  return Boolean(STATUS_TRANSITIONS[from] && STATUS_TRANSITIONS[from].includes(to));
}

function isValidPaymentStatus(status) {
  return PAYMENT_STATUSES.includes(status);
}

module.exports = {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  departmentForCategory,
  canTransition,
  isValidPaymentStatus,
};
