const express = require('express');
const router = express.Router();
const { sendMessage, getThreads, getConversation, getContacts } = require('../controllers/messageController');
const { protect } = require('../middleware/authMiddleware');

// All message routes need login (any role; the role rule is checked when sending)
router.use(protect);

router.post('/', sendMessage);
router.get('/threads', getThreads);
router.get('/contacts', getContacts);
router.get('/with/:userId', getConversation);

module.exports = router;
