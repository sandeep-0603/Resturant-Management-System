const ORDER_STATUSES = ['pending', 'confirmed', 'preparing', 'ready', 'delivered', 'cancelled'];
const PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'];

const STATUS_TRANSITIONS = {
  pending:   ['confirmed', 'cancelled'],
  confirmed: ['delivered', 'cancelled'],
  preparing: ['delivered', 'cancelled'], // legacy compatibility
  ready:     ['delivered', 'cancelled'], // legacy compatibility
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
  canTransition,
  isValidPaymentStatus,
};
