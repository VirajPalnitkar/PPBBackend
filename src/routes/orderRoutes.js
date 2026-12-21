const express = require('express');
const {
  getOrders,
  createOrder,
  getOrderById,
  updateOrder,
  deleteOrder,
  sendOrderNotification,
} = require('../controllers/orderController');

const router = express.Router();

// Specific routes must come BEFORE dynamic routes to avoid conflicts
router.post('/send-notification', sendOrderNotification);
router.post('/send-confirmation', sendOrderNotification);

// Dynamic routes (with :id parameter) come last
router.route('/').get(getOrders).post(createOrder);
router.route('/:id').get(getOrderById).put(updateOrder).delete(deleteOrder);

module.exports = router;
