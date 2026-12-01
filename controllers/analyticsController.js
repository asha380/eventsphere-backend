const User = require('../models/User');
const Expo = require('../models/Expo');
const Booth = require('../models/Booth');
const Session = require('../models/Session');
const Feedback = require('../models/Feedback');
const { sendError } = require('../utils/validate');

const TOP = 5;

// $ifNull: old records without the list count as 0 instead of crashing $size

// Turn [{ _id: 'booked', count: 2 }] into { available: 0, pending: 0, booked: 2 }
const countsByKey = (rows, keys) => {
  const result = Object.fromEntries(keys.map((key) => [key, 0]));
  rows.forEach((row) => {
    if (row._id in result) result[row._id] = row.count;
  });
  return result;
};

// Dashboard numbers for the admin (spec feature 5)
// Route: GET /api/admin/analytics
const getAnalytics = async (req, res) => {
  try {
    // All counts run at the same time
    const [users, registrations, booths, topSessions, topBooths, feedback] = await Promise.all([
      User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),

      Expo.aggregate([
        { $project: { title: 1, registrations: { $size: { $ifNull: ['$registeredAttendees', []] } } } },
        { $sort: { registrations: -1, title: 1 } },
      ]),

      Booth.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),

      Session.aggregate([
        { $project: { title: 1, expo: 1, bookmarks: { $size: { $ifNull: ['$registeredAttendees', []] } } } },
        { $sort: { bookmarks: -1, title: 1 } },
        { $limit: TOP },
        {
          $lookup: {
            from: 'expos',
            localField: 'expo',
            foreignField: '_id',
            as: 'expo',
            pipeline: [{ $project: { title: 1 } }],
          },
        },
        { $unwind: { path: '$expo', preserveNullAndEmptyArrays: true } },
      ]),

      Booth.find()
        .sort({ views: -1, boothNumber: 1 })
        .limit(TOP)
        .select('boothNumber views status expo exhibitor')
        .populate('expo', 'title')
        .populate('exhibitor', 'name companyName'),

      Feedback.aggregate([
        { $group: { _id: null, count: { $sum: 1 }, averageRating: { $avg: '$rating' } } },
      ]),
    ]);

    const average = feedback[0]?.averageRating;

    res.json({
      usersByRole: countsByKey(users, ['admin', 'exhibitor', 'attendee']),
      registrationsPerExpo: registrations,
      boothsByStatus: countsByKey(booths, ['available', 'pending', 'booked']),
      topSessions,
      topBooths,
      feedback: {
        count: feedback[0]?.count || 0,
        // One decimal, e.g. 4.3. null when there is no feedback yet.
        averageRating: average == null ? null : Math.round(average * 10) / 10,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};

module.exports = { getAnalytics };
