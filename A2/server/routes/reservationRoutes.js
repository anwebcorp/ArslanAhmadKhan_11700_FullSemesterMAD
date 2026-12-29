const express = require('express');
const router = express.Router();
const {
  createReservation,
  getMyReservations,
  getAllReservations,
  updateReservationStatus,
  getTables,
  cancelMyReservation
} = require('../controllers/reservationController');
const { protect, managerOnly } = require('../middleware/auth');

router.get('/tables', protect, getTables);
router.post('/', protect, createReservation);
router.get('/my', protect, getMyReservations);
router.delete('/:id', protect, cancelMyReservation);
router.get('/', protect, managerOnly, getAllReservations);
router.patch('/:id/status', protect, managerOnly, updateReservationStatus);

module.exports = router;