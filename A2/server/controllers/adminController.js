const User = require('../models/User');
const Order = require('../models/Order');

exports.getCustomers = async (req, res) => {
  try {
    const [customers, orderSummaries] = await Promise.all([
      User.find({ role: 'customer' }).select('name email createdAt').sort({ createdAt: -1 }),
      Order.aggregate([
        { $match: { status: { $ne: 'Cancelled' } } },
        {
          $group: {
            _id: '$userId',
            orderCount: { $sum: 1 },
            totalSpend: {
              $sum: {
                $cond: [{ $ne: ['$paymentStatus', 'Unpaid'] }, '$total', 0]
              }
            }
          }
        }
      ])
    ]);

    const summaryByUser = new Map(
      orderSummaries.map((summary) => [String(summary._id), summary])
    );
    res.status(200).json(customers.map((customer) => {
      const summary = summaryByUser.get(String(customer._id));
      return {
        id: customer._id,
        name: customer.name,
        email: customer.email,
        createdAt: customer.createdAt,
        orderCount: summary?.orderCount || 0,
        totalSpend: summary?.totalSpend || 0
      };
    }));
  } catch (error) {
    console.error('Admin request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};
