const express = require('express');
const router = express.Router();
const { validateDeal } = require('../controllers/dealController');
const { protect } = require('../middleware/auth');

router.post('/validate', protect, validateDeal);

module.exports = router;
