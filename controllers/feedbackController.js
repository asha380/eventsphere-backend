
const Feedback = require('../models/Feedback');
const Expo = require('../models/Expo');
const { rejectMissing, sendError } = require('../utils/validate');

// Send a suggestion or report an issue (any logged-in user)
// The expo is optional: without it, the feedback is about the site in general.
const submitFeedback = async (req, res) => {
  try {
    const { type, rating, comment } = req.body;
    const expo = req.body.expo || null;

    if (rejectMissing(res, req.body, ['rating', 'comment'])) return;

    // Don't save feedback for an expo that doesn't exist
    if (expo && !(await Expo.exists({ _id: expo }))) {
      return res.status(404).json({ message: 'Expo not found' });
    }

    // Only these fields are saved; the user can't set adminReply
    const feedback = await Feedback.create({
      user: req.user._id,
      expo,
      type,
      rating,
      comment,
    });

    res.status(201).json({
      message: 'Thank you for your feedback!',
      feedback,
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Get all feedback submitted by users (Admin only)
const getAllFeedbacks = async (req, res) => {
  try {
    // Fetch feedback with user and expo details
    const feedbacks = await Feedback.find()
      .sort({ createdAt: -1 })
      .populate('user', 'name email role digitalPassId')
      .populate('expo', 'title');

    res.json(feedbacks);
  } catch (error) {
    sendError(res, error);
  }
};

// My own feedback with the admin's replies, newest first
const getMyFeedback = async (req, res) => {
  try {
    const feedbacks = await Feedback.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .populate('expo', 'title');

    res.json(feedbacks);
  } catch (error) {
    sendError(res, error);
  }
};

// Add an admin reply to user feedback (Admin only)
const replyFeedback = async (req, res) => {
  try {
    // Find the feedback by its ID
    const feedback = await Feedback.findById(req.params.id);

    if (!feedback) {
      return res.status(404).json({
        message: 'Feedback not found',
      });
    }

    if (rejectMissing(res, req.body, ['adminReply'])) return;

    // Save the admin's reply
    feedback.adminReply = String(req.body.adminReply);

    await feedback.save();

    res.json({
      message: 'Reply added',
      feedback,
    });
  } catch (error) {
    sendError(res, error);
  }
};

// Export all feedback controller functions
module.exports = {
  submitFeedback,
  getAllFeedbacks,
  getMyFeedback,
  replyFeedback,
};
