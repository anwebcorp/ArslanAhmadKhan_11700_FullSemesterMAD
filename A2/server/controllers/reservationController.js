const Reservation = require('../models/Reservation');
const Table = require('../models/Table');

exports.getTables = async (req, res) => {
  try {
    const tables = await Table.find({ isAvailable: true }).sort({ tableNumber: 1 });
    res.status(200).json(tables);
  } catch (error) {
    console.error('Reservation request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};

exports.createReservation = async (req, res) => {
  try {
    const { tableId, date, timeSlot, partySize } = req.body;

    const table = await Table.findById(tableId);
    if (!table) {
      return res.status(404).json({ message: 'Table not found' });
    }

    if (table.capacity < partySize) {
      return res.status(400).json({ message: `Table capacity (${table.capacity}) is smaller than party size (${partySize})` });
    }

    // Check availability conflict
    const existingBooking = await Reservation.findOne({
      tableId,
      date,
      timeSlot,
      status: { $nin: ['Declined', 'Cancelled'] }
    });

    if (existingBooking) {
      return res.status(409).json({ message: 'Table is already booked for this date and time slot' });
    }

    const reservation = await Reservation.create({
      userId: req.user._id,
      tableId,
      date,
      timeSlot,
      partySize,
      phone: req.body.phone
    });

    res.status(201).json(reservation);
  } catch (error) {
    console.error('Reservation request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};

exports.getMyReservations = async (req, res) => {
  try {
    const reservations = await Reservation.find({ userId: req.user._id }).populate('tableId').sort({ createdAt: -1 });
    res.status(200).json(reservations);
  } catch (error) {
    console.error('Reservation request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};

exports.cancelMyReservation = async (req, res) => {
  try {
    const reservation = await Reservation.findOne({
      _id: req.params.id,
      userId: req.user._id
    });

    if (!reservation) {
      return res.status(404).json({ message: 'Reservation not found' });
    }

    if (reservation.status !== 'Pending') {
      return res.status(400).json({ message: 'Only pending reservations can be cancelled' });
    }

    reservation.status = 'Cancelled';
    await reservation.save();
    res.status(200).json(reservation);
  } catch (error) {
    console.error('Reservation request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};

exports.getAllReservations = async (req, res) => {
  try {
    const reservations = await Reservation.find().populate('userId', 'name email').populate('tableId').sort({ createdAt: -1 });
    res.status(200).json(reservations);
  } catch (error) {
    console.error('Reservation request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};

exports.updateReservationStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!['Accepted', 'Declined'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status value' });
    }

    const reservation = await Reservation.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );

    if (!reservation) {
      return res.status(404).json({ message: 'Reservation not found' });
    }

    res.status(200).json(reservation);
  } catch (error) {
    console.error('Reservation request failed:', error.name);
    res.status(500).json({ message: 'Internal server error' });
  }
};