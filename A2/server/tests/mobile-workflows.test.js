const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

let createdOrder;
let existingOrder;
let reservationRecord;
let reservationQuery;
let promoDeal = { code: 'WELCOME10', discountPercent: 10, isActive: true };

const orderModel = {
  create: async (order) => {
    createdOrder = order;
    return order;
  },
  findById: async () => existingOrder
};
const menuItemModel = {
  findById: async (id) => ({
    _id: id,
    name: 'Test meal',
    price: 100,
    isAvailable: true
  })
};
const reservationModel = {
  findOne: async (query) => {
    reservationQuery = query;
    return reservationRecord;
  }
};
const dealModel = {
  findOne: async ({ code }) => code === promoDeal?.code ? promoDeal : null
};

const orderControllerPath = path.resolve(__dirname, '../controllers/orderController.js');
const reservationControllerPath = path.resolve(__dirname, '../controllers/reservationController.js');
const originalLoad = Module._load;

Module._load = function (request, parent, isMain) {
  if (parent.filename === orderControllerPath && request === '../models/Order') return orderModel;
  if (parent.filename === orderControllerPath && request === '../models/MenuItem') return menuItemModel;
  if (parent.filename === orderControllerPath && request === '../models/Deal') return dealModel;
  if (parent.filename === reservationControllerPath && request === '../models/Reservation') return reservationModel;
  return originalLoad.call(this, request, parent, isMain);
};

const orderController = require('../controllers/orderController');
const reservationController = require('../controllers/reservationController');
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

test('creates orders using database prices and the validated promo calculation', async () => {
  createdOrder = null;
  promoDeal = { code: 'WELCOME10', discountPercent: 10, isActive: true };
  const res = response();
  const previousPaymentUrl = process.env.PAYONEER_PAYMENT_URL;
  process.env.PAYONEER_PAYMENT_URL = 'https://link.payoneer.com/test-link';

  try {
    await orderController.createOrder({
      body: {
        type: 'Takeaway',
        promoCode: 'WELCOME10',
        items: [{ menuItemId: 'menu-item', quantity: 2, price: 0 }]
      },
      user: { _id: 'customer' }
    }, res);
  } finally {
    if (previousPaymentUrl === undefined) delete process.env.PAYONEER_PAYMENT_URL;
    else process.env.PAYONEER_PAYMENT_URL = previousPaymentUrl;
  }

  assert.equal(res.statusCode, 201);
  assert.equal(createdOrder.subtotal, 200);
  assert.equal(createdOrder.serviceCharge, 10);
  assert.equal(createdOrder.salesTax, 30);
  assert.equal(createdOrder.discount, 20);
  assert.equal(createdOrder.total, 220);
  assert.equal(createdOrder.items[0].price, 100);
  assert.equal(createdOrder.promoCode, 'WELCOME10');
  assert.equal(createdOrder.paymentStatus, 'Unpaid');
  assert.equal(createdOrder.paymentMethod, 'Payoneer');
  assert.equal(res.body.paymentUrl, 'https://link.payoneer.com/test-link');
});

test('requires payment confirmation before an unpaid order can be prepared', async () => {
  existingOrder = {
    status: 'Pending',
    paymentMethod: 'Payoneer',
    paymentStatus: 'Unpaid',
    save: async function () {}
  };
  const res = response();

  await orderController.updateOrderStatus({
    params: { id: 'order-id' },
    body: { status: 'Preparing' }
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(existingOrder.status, 'Pending');
  assert.match(res.body.message, /Payment must be confirmed/);
});

test('records the manager who manually confirms Payoneer payment', async () => {
  existingOrder = {
    status: 'Pending',
    paymentMethod: 'Payoneer',
    paymentStatus: 'Unpaid',
    save: async function () {}
  };
  const res = response();

  await orderController.confirmOrderPayment({
    params: { id: 'order-id' },
    user: { _id: 'manager-id' }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(existingOrder.paymentStatus, 'Paid');
  assert.equal(existingOrder.paymentVerifiedBy, 'manager-id');
  assert.ok(existingOrder.paymentVerifiedAt instanceof Date);
});

test('does not create an order when the configured payment URL is not a trusted Payoneer HTTPS link', async () => {
  const previousPaymentUrl = process.env.PAYONEER_PAYMENT_URL;
  process.env.PAYONEER_PAYMENT_URL = 'https://payoneer.com.attacker.example/payment';
  createdOrder = null;
  const res = response();

  try {
    await orderController.createOrder({
      body: { type: 'Takeaway', items: [{ menuItemId: 'menu-item', quantity: 1 }] },
      user: { _id: 'customer' }
    }, res);
  } finally {
    if (previousPaymentUrl === undefined) delete process.env.PAYONEER_PAYMENT_URL;
    else process.env.PAYONEER_PAYMENT_URL = previousPaymentUrl;
  }

  assert.equal(res.statusCode, 503);
  assert.equal(createdOrder, null);
});

test('only the order owner can request its Payoneer payment link', async () => {
  const previousPaymentUrl = process.env.PAYONEER_PAYMENT_URL;
  process.env.PAYONEER_PAYMENT_URL = 'https://link.payoneer.com/test-link';
  existingOrder = {
    _id: 'order-id',
    userId: 'customer-id',
    paymentMethod: 'Payoneer',
    paymentStatus: 'Unpaid',
    status: 'Pending',
    total: 220
  };
  const res = response();

  try {
    await orderController.getPayoneerPaymentLink({
      params: { id: 'order-id' },
      user: { _id: 'another-customer', role: 'customer' }
    }, res);
  } finally {
    if (previousPaymentUrl === undefined) delete process.env.PAYONEER_PAYMENT_URL;
    else process.env.PAYONEER_PAYMENT_URL = previousPaymentUrl;
  }

  assert.equal(res.statusCode, 403);
});

test('rejects invalid and inherited promo-code properties', async () => {
  for (const promoCode of ['INVALID', 'constructor']) {
    const res = response();
    await orderController.createOrder({
      body: { type: 'Takeaway', promoCode, items: [{ menuItemId: 'menu-item', quantity: 1 }] },
      user: { _id: 'customer' }
    }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /invalid, inactive, or expired/);
  }
});

test('rejects inactive and expired deals when creating an order', async () => {
  for (const deal of [
    { code: 'WELCOME10', discountPercent: 10, isActive: false },
    { code: 'WELCOME10', discountPercent: 10, isActive: true, expiresAt: new Date(Date.now() - 1000) }
  ]) {
    promoDeal = deal;
    const res = response();
    await orderController.createOrder({
      body: { type: 'Takeaway', promoCode: 'WELCOME10', items: [{ menuItemId: 'menu-item', quantity: 1 }] },
      user: { _id: 'customer' }
    }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /invalid, inactive, or expired/);
  }
});

test('cancels only the authenticated customer’s pending reservation', async () => {
  reservationRecord = {
    status: 'Pending',
    save: async function () {}
  };
  let res = response();

  await reservationController.cancelMyReservation({
    params: { id: 'reservation-id' },
    user: { _id: 'customer-id' }
  }, res);

  assert.deepEqual(reservationQuery, { _id: 'reservation-id', userId: 'customer-id' });
  assert.equal(res.statusCode, 200);
  assert.equal(reservationRecord.status, 'Cancelled');

  reservationRecord.status = 'Accepted';
  res = response();
  await reservationController.cancelMyReservation({
    params: { id: 'reservation-id' },
    user: { _id: 'customer-id' }
  }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(reservationRecord.status, 'Accepted');
});
