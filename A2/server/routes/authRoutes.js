const express = require('express');
const router = express.Router();
const { authRateLimit } = require('../middleware/security');
const { register, login } = require('../controllers/authController');

router.use(authRateLimit);
router.post('/register', register);
router.post('/login', login);

module.exports = router;