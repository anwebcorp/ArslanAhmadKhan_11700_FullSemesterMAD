const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

let customerRecords;
let orderSummaries;
let createdDeal;
let storedDeal;
let storedAdmin;
let customerProjection;
let customerQuery;

const userModel = {
  find: (query) => {
    customerQuery = query;
    return {
      select: (projection) => {
        customerProjection = projection;
        return { sort: async () => customerRecords };
      }
    };
  },
  findOne: async () => storedAdmin,
  create: async (user) => {
    storedAdmin = { ...user };
    return storedAdmin;
  }
};
const orderModel = {
  aggregate: async (pipeline) => {
    assert.deepEqual(pipeline[0], { $match: { status: { $ne: 'Cancelled' } } });
    assert.deepEqual(pipeline[1].$group.totalSpend, {
      $sum: {
        $cond: [{ $ne: ['$paymentStatus', 'Unpaid'] }, '$total', 0]
      }
    });
    return orderSummaries;
  }
};
const dealModel = {
  find: () => ({ sort: async () => storedDeal ? [storedDeal] : [] }),
  findOne: async ({ code }) => storedDeal?.code === code ? storedDeal : null,
  create: async (deal) => {
    createdDeal = { _id: '0123456789abcdef01234567', ...deal };
    storedDeal = createdDeal;
    return createdDeal;
  },
  findByIdAndUpdate: async (id, update) => {
    if (id !== storedDeal?._id) return null;
    storedDeal = { ...storedDeal, ...update.$set };
    return storedDeal;
  }
};

const userPath = path.resolve(__dirname, '../models/User.js');
const orderPath = path.resolve(__dirname, '../models/Order.js');
const dealPath = path.resolve(__dirname, '../models/Deal.js');
const adminControllerPath = path.resolve(__dirname, '../controllers/adminController.js');
const dealControllerPath = path.resolve(__dirname, '../controllers/dealController.js');
const bootstrapPath = path.resolve(__dirname, '../config/initializeAdminAccount.js');
const authPath = path.resolve(__dirname, '../middleware/auth.js');
const originalLoad = Module._load;

Module._load = function (request, parent, isMain) {
  if (parent.filename === adminControllerPath && request === '../models/User') return userModel;
  if (parent.filename === adminControllerPath && request === '../models/Order') return orderModel;
  if (parent.filename === dealControllerPath && request === '../models/Deal') return dealModel;
  if (parent.filename === bootstrapPath && request === '../models/User') return userModel;
  if (parent.filename === authPath && request === '../models/User') return userModel;
  return originalLoad.call(this, request, parent, isMain);
};

const adminController = require('../controllers/adminController');
const dealController = require('../controllers/dealController');
const initializeAdminAccount = require('../config/initializeAdminAccount');
const { adminOnly, managerOnly } = require('../middleware/auth');
Module._load = originalLoad;

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  }
});

test('returns customer profile and non-cancelled order summaries without password fields', async () => {
  customerRecords = [
    { _id: 'customer-id', name: 'Customer One', email: 'customer@example.com', createdAt: new Date('2026-01-01') },
    { _id: 'new-customer', name: 'New Customer', email: 'new@example.com', createdAt: new Date('2026-02-01') }
  ];
  orderSummaries = [{ _id: 'customer-id', orderCount: 2, totalSpend: 2500 }];
  const res = response();

  await adminController.getCustomers({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(customerQuery, { role: 'customer' });
  assert.equal(customerProjection, 'name email createdAt');
  assert.deepEqual(res.body.map(({ orderCount, totalSpend }) => ({ orderCount, totalSpend })), [
    { orderCount: 2, totalSpend: 2500 },
    { orderCount: 0, totalSpend: 0 }
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(res.body[0], 'password'), false);
});

test('creates normalized percentage promo codes and rejects duplicate or invalid deals', async () => {
  storedDeal = null;
  createdDeal = null;
  const res = response();
  await dealController.createDeal({ body: { code: ' lunch_15 ', title: 'Lunch deal', discountPercent: '15' } }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(createdDeal.code, 'LUNCH_15');
  assert.equal(createdDeal.discountPercent, 15);

  assert.equal(createdDeal.expiresAt, null);
  const duplicate = response();
  await dealController.createDeal({ body: { code: 'LUNCH_15', title: 'Duplicate', discountPercent: 10 } }, duplicate);
  assert.equal(duplicate.statusCode, 409);

  const invalid = response();
  await dealController.createDeal({ body: { code: 'BAD', title: 'Invalid', discountPercent: 101 } }, invalid);
  assert.equal(invalid.statusCode, 400);
});

test('expires date-only deals at the end of the selected date and rejects invalid dates', async () => {
  storedDeal = null;
  const res = response();
  await dealController.createDeal({
    body: { code: 'DATE15', title: 'Date deal', discountPercent: 15, expiresAt: '2026-12-31' }
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(createdDeal.expiresAt.toISOString(), '2026-12-31T23:59:59.999Z');

  const invalidDate = response();
  await dealController.createDeal({
    body: { code: 'BADDATE', title: 'Bad date', discountPercent: 15, expiresAt: '2026-02-31' }
  }, invalidDate);
  assert.equal(invalidDate.statusCode, 400);
});

test('validates active deals and rejects inactive or expired deals', async () => {
  storedDeal = { code: 'LUNCH_15', title: 'Lunch deal', discountPercent: 15, isActive: true };
  let res = response();
  await dealController.validateDeal({ body: { code: ' lunch_15 ' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.discountPercent, 15);

  storedDeal = { ...storedDeal, isActive: false };
  res = response();
  await dealController.validateDeal({ body: { code: 'LUNCH_15' } }, res);
  assert.equal(res.statusCode, 400);

  storedDeal = { ...storedDeal, isActive: true, expiresAt: new Date(Date.now() - 1000) };
  res = response();
  await dealController.validateDeal({ body: { code: 'LUNCH_15' } }, res);
  assert.equal(res.statusCode, 400);
});

test('only admins pass the admin route guard, while admins retain manager permissions', () => {
  let nextCalled = false;
  let res = response();
  adminOnly({ user: { role: 'manager' } }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);

  nextCalled = false;
  res = response();
  adminOnly({ user: { role: 'admin' } }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  nextCalled = false;
  managerOnly({ user: { role: 'admin' } }, response(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('deactivates a deal and rejects malformed deal IDs', async () => {
  storedDeal = { _id: '0123456789abcdef01234567', code: 'LUNCH_15', isActive: true };
  let res = response();
  await dealController.updateDeal({ params: { id: storedDeal._id }, body: { isActive: false } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.isActive, false);

  res = response();
  await dealController.updateDeal({ params: { id: 'bad-id' }, body: { isActive: true } }, res);
  assert.equal(res.statusCode, 400);
});

test('bootstraps an admin account with a bcrypt hash, not a stored plaintext password', async () => {
  storedAdmin = null;
  const bcrypt = require('bcryptjs');
  await initializeAdminAccount({ ADMIN_EMAIL: ' Admin@Example.com ', ADMIN_PASSWORD: 'Long-enough-test-password' });

  assert.equal(storedAdmin.email, 'admin@example.com');
  assert.equal(storedAdmin.role, 'admin');
  assert.notEqual(storedAdmin.password, 'Long-enough-test-password');
  assert.equal(await bcrypt.compare('Long-enough-test-password', storedAdmin.password), true);
});

test('does not bootstrap a partial admin credential configuration', async () => {
  await assert.rejects(
    initializeAdminAccount({ ADMIN_EMAIL: 'admin@example.com' }),
    /ADMIN_EMAIL and an ADMIN_PASSWORD/
  );
});
