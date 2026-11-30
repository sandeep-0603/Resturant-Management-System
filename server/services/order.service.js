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

const STATUS_TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'delivered', 'cancelled'],
  served: ['delivered', 'paid', 'cancelled'],
  delivered: ['paid', 'cancelled'],
  paid: [],
  cancelled: [],
};

function canTransition(from, to) {
  return Boolean(STATUS_TRANSITIONS[from] && STATUS_TRANSITIONS[from].includes(to));
}

const ITEM_TRANSITIONS = {
  pending: ['accepted'],
  accepted: ['preparing'],
  preparing: ['ready'],
  ready: ['served'],
  served: [],
};

function canTransitionItem(from, to) {
  return Boolean(ITEM_TRANSITIONS[from] && ITEM_TRANSITIONS[from].includes(to));
}

module.exports = {
  departmentForCategory,
  canTransition,
  canTransitionItem,
};
