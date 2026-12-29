const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const dotenv = require('dotenv');
dotenv.config();

const path = require('path');
const connectDB = require('./config/db');
const initializeAdminAccount = require('./config/initializeAdminAccount');
const { allowedOrigins, assertJwtSecret } = require('./middleware/security');

const app = express();

const initializeDatabase = async () => {
  if (global.__USING_MEMORY_DB__) {
    const User = require('./models/User');
    const MenuItem = require('./models/MenuItem');
    const Table = require('./models/Table');
    const bcrypt = require('bcryptjs');

    if (await User.countDocuments() === 0) {
      const password = await bcrypt.hash('password123', 10);
      await User.insertMany([
        { name: 'Customer', email: 'customer@test.com', password, role: 'customer' },
        { name: 'Manager', email: 'manager@test.com', password, role: 'manager' }
      ]);
    }
    if (await MenuItem.countDocuments() === 0) {
      const seedMenu = [
        ['Garlic Bread', 'Crispy toasted bread with garlic butter', 450, 'Starters', true],
        ['Bruschetta', 'Grilled bread with tomatoes', 500, 'Starters', true],
        ['Margherita Pizza', 'Mozzarella, tomato sauce and basil', 1200, 'Mains', true],
        ['Zinger Burger', 'Crispy chicken with lettuce', 850, 'Mains', true],
        ['Fettuccine Alfredo', 'Creamy parmesan pasta with chicken', 1350, 'Mains', true],
        ['Chocolate Lava Cake', 'Warm chocolate cake', 650, 'Desserts', true],
        ['New York Cheesecake', 'Classic creamy cheesecake', 750, 'Desserts', true],
        ['Fresh Mint Lemonade', 'Chilled lemon and mint drink', 300, 'Drinks', true]
      ];
      await MenuItem.insertMany(seedMenu.map(([name, description, price, category, isAvailable]) =>
        ({ name, description, price, category, isAvailable })
      ));
    }
    if (await Table.countDocuments() === 0) {
      await Table.insertMany([
        { tableNumber: 1, capacity: 2 },
        { tableNumber: 2, capacity: 4 },
        { tableNumber: 3, capacity: 6 },
        { tableNumber: 4, capacity: 8 }
      ]);
    }
  }
};

const initializeDefaultDeals = async () => {
  const Deal = require('./models/Deal');
  const defaultDeals = [
    { code: 'WELCOME10', title: 'Welcome offer', discountPercent: 10 },
    { code: 'FEAST20', title: 'Feast offer', discountPercent: 20 }
  ];

  await Promise.all(defaultDeals.map((deal) =>
    Deal.updateOne({ code: deal.code }, { $setOnInsert: deal }, { upsert: true })
  ));
};

app.disable('x-powered-by');
app.use(helmet({ hsts: process.env.NODE_ENV === 'production' }));
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  maxAge: 600
}));
app.use(express.json({ limit: '64kb' }));

// Routes
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', time: new Date().toISOString() });
});

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/deals', require('./routes/dealRoutes'));
app.use('/api/menu', require('./routes/menuRoutes'));
app.use('/api/orders', require('./routes/orderRoutes'));
app.use('/api/reservations', require('./routes/reservationRoutes'));

app.use(express.static(path.join(__dirname, '..', 'dist')));

// 404 Handler
app.use((req, res, next) => {
  res.status(404).json({ message: 'Route not found' });
});

// Global Error Handler
app.use((err, req, res, next) => {
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500
    ? err.status
    : 500;
  if (status === 500) console.error('Unhandled API error:', err.name);
  const message = status === 413
    ? 'Request body is too large'
    : status === 400
      ? 'Invalid request body'
      : 'Internal server error';
  res.status(status).json({ message });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  assertJwtSecret();
  await connectDB();
  await initializeDatabase();
  await initializeAdminAccount();
  await initializeDefaultDeals();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
};

startServer().catch((error) => {
  console.error(`Server startup failed: ${error.message}`);
  process.exit(1);
});