const bcrypt = require('bcryptjs');
const User = require('../models/User');

const initializeAdminAccount = async (env = process.env) => {
  const email = typeof env.ADMIN_EMAIL === 'string' ? env.ADMIN_EMAIL.trim().toLowerCase() : '';
  const password = env.ADMIN_PASSWORD;

  if (!email && !password) return;
  if (!email || typeof password !== 'string' || password.length < 8) {
    throw new Error('ADMIN_EMAIL and an ADMIN_PASSWORD of at least 8 characters must both be configured');
  }

  let user = await User.findOne({ email });
  if (user && user.role === 'admin' && await bcrypt.compare(password, user.password)) return;

  const hashedPassword = await bcrypt.hash(password, 10);
  if (user) {
    user.role = 'admin';
    user.password = hashedPassword;
    await user.save();
    return;
  }

  await User.create({
    name: 'Restaurant Admin',
    email,
    password: hashedPassword,
    role: 'admin'
  });
};

module.exports = initializeAdminAccount;
