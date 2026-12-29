const express = require('express');
const controller = require('../controllers/workCalendarController');
const requireAuth = require('../middlewares/authMiddleware');
const requireRole = require('../middlewares/roleMiddleware');

const router = express.Router();

router.use(requireAuth);

// Semua yang login (termasuk akun Display/TV) boleh baca; hanya Admin yang mengubah.
router.get('/', controller.list);
router.put('/', requireRole('Admin'), controller.update);

module.exports = router;
