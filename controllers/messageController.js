const mongoose = require('mongoose');
const Message = require('../models/Message');
const User = require('../models/User');
const { escapeRegex, rejectMissing, sendError } = require('../utils/validate');

// What we show about the other person in the inbox
const CONTACT_FIELDS = 'name role companyName logoUrl';

// Spec: attendee↔exhibitor, exhibitor↔admin, exhibitor↔exhibitor.
// In short: one of the two must be an exhibitor.
const canMessage = (roleA, roleB) => roleA === 'exhibitor' || roleB === 'exhibitor';

// Send a message
// Route: POST /api/messages   body: { to, text }
const sendMessage = async (req, res) => {
  try {
    const { to, text } = req.body;

    if (rejectMissing(res, req.body, ['to', 'text'])) return;

    if (typeof text !== 'string') {
      return res.status(400).json({ message: 'Message must be text' });
    }

    if (String(to) === String(req.user._id)) {
      return res.status(400).json({ message: 'You cannot message yourself' });
    }

    const receiver = await User.findOne({ _id: to, isActive: true }).select('role');

    if (!receiver) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (!canMessage(req.user.role, receiver.role)) {
      return res.status(403).json({ message: `A ${req.user.role} cannot message a ${receiver.role}` });
    }

    const message = await Message.create({ from: req.user._id, to: receiver._id, text });

    res.status(201).json(message);
  } catch (error) {
    sendError(res, error);
  }
};

// My conversations: one row per person, newest first, with unread count
// Route: GET /api/messages/threads
const getThreads = async (req, res) => {
  try {
    const me = new mongoose.Types.ObjectId(String(req.user._id));

    const threads = await Message.aggregate([
      { $match: { $or: [{ from: me }, { to: me }] } },
      { $sort: { createdAt: -1 } },
      // Group by "the other person"
      {
        $group: {
          _id: { $cond: [{ $eq: ['$from', me] }, '$to', '$from'] },
          lastMessage: { $first: '$$ROOT' },
          unread: {
            $sum: { $cond: [{ $and: [{ $eq: ['$to', me] }, { $eq: ['$read', false] }] }, 1, 0] },
          },
        },
      },
      { $sort: { 'lastMessage.createdAt': -1 } },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user',
          pipeline: [{ $project: { name: 1, role: 1, companyName: 1, logoUrl: 1 } }],
        },
      },
      { $unwind: '$user' },
      {
        $project: {
          _id: 0,
          user: 1,
          unread: 1,
          lastMessage: { text: 1, from: 1, createdAt: 1 },
        },
      },
    ]);

    res.json(threads);
  } catch (error) {
    sendError(res, error);
  }
};

// The conversation with one person (oldest first). Marks their messages to me as read.
// Route: GET /api/messages/with/:userId
const getConversation = async (req, res) => {
  try {
    const other = await User.findById(req.params.userId).select(CONTACT_FIELDS);

    if (!other) {
      return res.status(404).json({ message: 'User not found' });
    }

    const between = {
      $or: [
        { from: req.user._id, to: other._id },
        { from: other._id, to: req.user._id },
      ],
    };

    await Message.updateMany({ from: other._id, to: req.user._id, read: false }, { read: true });

    // Last 200 messages is plenty for a project inbox
    const messages = (await Message.find(between).sort({ createdAt: -1 }).limit(200)).reverse();

    res.json({ user: other, messages });
  } catch (error) {
    sendError(res, error);
  }
};

// People I can start a chat with (same rule as sending), searched by name or company
// Route: GET /api/messages/contacts?q=
const getContacts = async (req, res) => {
  try {
    const filter = { _id: { $ne: req.user._id }, isActive: true };

    // An exhibitor can message anyone; everyone else only exhibitors
    if (req.user.role !== 'exhibitor') filter.role = 'exhibitor';

    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (q) {
      const match = { $regex: escapeRegex(q), $options: 'i' };
      filter.$or = [{ name: match }, { companyName: match }];
    }

    const contacts = await User.find(filter)
      .select(CONTACT_FIELDS)
      .sort({ role: 1, companyName: 1, name: 1 })
      .limit(20);

    res.json(contacts);
  } catch (error) {
    sendError(res, error);
  }
};

module.exports = { sendMessage, getThreads, getConversation, getContacts };
