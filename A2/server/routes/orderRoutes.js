const express = require('express');
const router = express.Router();
const {
  createOrder,
  getPayoneerPaymentLink,
  getMyOrders,
  getAllOrders,
  updateOrderStatus,
  confirmOrderPayment
} = require('../controllers/orderController');
const { protect, managerOnly } = require('../middleware/auth');

router.post('/', protect, createOrder);
router.get('/my', protect, getMyOrders);
router.get('/', protect, managerOnly, getAllOrders);
router.get('/:id/payoneer-link', protect, getPayoneerPaymentLink);
router.patch('/:id/status', protect, managerOnly, updateOrderStatus);
router.post('/:id/confirm-payment', protect, managerOnly, confirmOrderPayment);

module.exports = router;