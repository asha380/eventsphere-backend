
const mongoose = require('mongoose');

// Feedback Schema
const feedbackSchema = new mongoose.Schema(
  {
    // User who submitted the feedback
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
    },

    // Expo this feedback is about (optional: feedback can be about the site in general)
    expo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Expo',
      default: null,
    },

    // A suggestion, or a problem the user wants fixed
    type: {
      type: String,
      enum: {
        values: ['suggestion', 'issue'],
        message: 'Type must be suggestion or issue',
      },
      default: 'suggestion',
    },

    // Rating given by the user (1 to 5 stars)
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be at least 1'],
      max: [5, 'Rating cannot exceed 5'],
    },

    // User's feedback or experience
    comment: {
      type: String,
      required: [true, 'Feedback comment is required'],
      trim: true,
      maxlength: [2000, 'Comment can be at most 2000 characters'],
    },

    // Reply provided by the admin
    adminReply: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Reply can be at most 2000 characters'],
    },
  },
  {
    timestamps: true,
  }
);

// Export Feedback model
module.exports = mongoose.model('Feedback', feedbackSchema);
