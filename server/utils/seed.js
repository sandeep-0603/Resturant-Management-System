const crypto = require('crypto');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');

const DEFAULT_MENU = [
  ['Paneer Tikka', 220, 'Starters', 'veg'],
  ['Hara Bhara Kebab', 180, 'Starters', 'veg'],
  ['Veg Manchurian', 200, 'Starters', 'veg'],
  ['Chilli Paneer', 240, 'Starters', 'veg'],
  ['Chicken Tikka', 280, 'Starters', 'nonveg'],
  ['Chicken 65', 260, 'Starters', 'nonveg'],
  ['Tandoori Chicken', 320, 'Starters', 'nonveg'],
  ['Fish Amritsari', 340, 'Starters', 'nonveg'],
  ['Butter Chicken', 350, 'Main Course', 'nonveg'],
  ['Chicken Curry', 320, 'Main Course', 'nonveg'],
  ['Paneer Butter Masala', 280, 'Main Course', 'veg'],
  ['Kadai Paneer', 270, 'Main Course', 'veg'],
  ['Dal Tadka', 180, 'Main Course', 'veg'],
  ['Dal Makhani', 220, 'Main Course', 'veg'],
  ['Butter Naan', 50, 'Indian Breads', 'veg'],
  ['Garlic Naan', 60, 'Indian Breads', 'veg'],
  ['Tandoori Roti', 35, 'Indian Breads', 'veg'],
  ['Jeera Rice', 150, 'Rice', 'veg'],
  ['Veg Pulao', 180, 'Rice', 'veg'],
  ['Chicken Biryani', 320, 'Rice', 'nonveg'],
  ['Samosa', 40, 'Snacks', 'veg'],
  ['Pav Bhaji', 120, 'Snacks', 'veg'],
  ['Masala Dosa', 100, 'Snacks', 'veg'],
  ['Gulab Jamun', 80, 'Desserts', 'veg'],
  ['Rasmalai', 100, 'Desserts', 'veg'],
  ['Kulfi', 60, 'Desserts', 'veg'],
  ['Mango Lassi', 80, 'Drinks', 'veg'],
  ['Cold Coffee', 90, 'Drinks', 'veg'],
  ['Chocolate Milkshake', 100, 'Drinks', 'veg'],
];

async function seedRestaurantDefaults(restaurantId) {
  const menuCount = await MenuItem.countDocuments({ restaurant: restaurantId });
  if (menuCount === 0) {
    await MenuItem.insertMany(DEFAULT_MENU.map(([name, price, category, type], index) => ({
      restaurant: restaurantId,
      name,
      price,
      category,
      type,
      available: true,
      sortOrder: index,
    })));
  }

  const tableCount = await Table.countDocuments({ restaurant: restaurantId });
  if (tableCount === 0) {
    await Table.insertMany(Array.from({ length: 10 }, (_, index) => ({
      restaurant: restaurantId,
      tableNumber: index + 1,
      capacity: 4,
      section: 'main',
      status: 'available',
      qrToken: crypto.randomUUID(),
    })));
  }
}

module.exports = { seedRestaurantDefaults };
