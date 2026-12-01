const express = require('express');
const router = express.Router();
const { getAnalytics } = require('../controllers/analyticsController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// Everything here is admin only
router.use(protect, authorizeRoles('admin'));

router.get('/analytics', getAnalytics);

module.exports = router;
