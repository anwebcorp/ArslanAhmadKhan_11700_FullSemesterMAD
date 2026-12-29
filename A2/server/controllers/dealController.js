const Deal = require('../models/Deal');
const mongoose = require('mongoose');

const isAvailable = (deal, now = new Date()) =>
  deal.isActive &&
  (!deal.startsAt || deal.startsAt <= now) &&
  (!deal.expiresAt || deal.expiresAt > now);

const parseDate = (value, endOfDay = false) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
    return date.toISOString().slice(0, 10) === value ? date : undefined;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

exports.listDeals = async (req, res) => {
  try {
    const deals = await Deal.find().sort({ createdAt: -1 });
    res.status(200).json(deals);
  } catch (error) {
    console.error('Deal request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};

exports.createDeal = async (req, res) => {
  try {
    const code = typeof req.body.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const discountPercent = Number(req.body.discountPercent);
    const startsAt = parseDate(req.body.startsAt);
    const expiresAt = parseDate(req.body.expiresAt, true);

    if (!/^[A-Z0-9_-]{3,32}$/.test(code) || !title) {
      return res.status(400).json({ message: 'Enter a title and a code of 3-32 letters, numbers, hyphens, or underscores' });
    }
    if (!Number.isFinite(discountPercent) || discountPercent < 1 || discountPercent > 100) {
      return res.status(400).json({ message: 'Discount must be between 1 and 100 percent' });
    }
    if (startsAt === undefined || expiresAt === undefined) {
      return res.status(400).json({ message: 'Enter valid start and expiry dates' });
    }
    if (startsAt && expiresAt && expiresAt <= startsAt) {
      return res.status(400).json({ message: 'Expiry date must be after the start date' });
    }
    if (await Deal.findOne({ code })) {
      return res.status(409).json({ message: 'A deal with this code already exists' });
    }

    const deal = await Deal.create({ code, title, discountPercent, startsAt, expiresAt, isActive: true });
    res.status(201).json(deal);
  } catch (error) {
    console.error('Deal request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};

exports.updateDeal = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid deal ID format' });
    }
    if (typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean' });
    }
    const deal = await Deal.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive: req.body.isActive } },
      { new: true, runValidators: true }
    );
    if (!deal) return res.status(404).json({ message: 'Deal not found' });
    res.status(200).json(deal);
  } catch (error) {
    console.error('Deal request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};

exports.validateDeal = async (req, res) => {
  try {
    const code = typeof req.body.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!code) return res.status(400).json({ message: 'Enter a promo code' });

    const deal = await Deal.findOne({ code });
    if (!deal || !isAvailable(deal)) {
      return res.status(400).json({ message: 'Promo code is invalid, inactive, or expired' });
    }

    res.status(200).json({
      code: deal.code,
      title: deal.title,
      discountPercent: deal.discountPercent
    });
  } catch (error) {
    console.error('Deal request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};

exports.isAvailable = isAvailable;
