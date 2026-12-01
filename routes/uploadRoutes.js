const express = require('express');
const router = express.Router();
const { receiveFile, uploadFile } = require('../controllers/uploadController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// Upload a logo or document (Exhibitor only). Login is checked BEFORE the file is read.
router.post('/', protect, authorizeRoles('exhibitor'), receiveFile, uploadFile);

module.exports = router;
