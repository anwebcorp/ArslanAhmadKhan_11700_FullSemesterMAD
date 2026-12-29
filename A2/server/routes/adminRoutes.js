const express = require('express');
const router = express.Router();
const { getCustomers } = require('../controllers/adminController');
const { listDeals, createDeal, updateDeal } = require('../controllers/dealController');
const { protect, adminOnly } = require('../middleware/auth');

router.use(protect, adminOnly);
router.get('/customers', getCustomers);
router.get('/deals', listDeals);
router.post('/deals', createDeal);
router.patch('/deals/:id', updateDeal);

module.exports = router;
