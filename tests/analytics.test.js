const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');
const Expo = require('../models/Expo');
const Booth = require('../models/Booth');
const Session = require('../models/Session');
const Feedback = require('../models/Feedback');

let admin, attendee;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  attendee = await makeUser('attendee');
});

const getAnalytics = (who) => request(app).get('/api/admin/analytics').set(who.auth);

const session = (expo, title, attendees = []) => ({
  expo: expo._id, title, description: 'd', speakerName: 's', topic: 'AI',
  hallLocation: 'H1', date: '2026-12-10', startTime: '10:00', endTime: '11:00',
  registeredAttendees: attendees,
});

test('empty database → all zeros, no crash', async () => {
  await clearDB();
  const freshAdmin = await makeUser('admin');

  const res = await getAnalytics(freshAdmin);

  expect(res.status).toBe(200);
  expect(res.body.usersByRole).toEqual({ admin: 1, exhibitor: 0, attendee: 0 });
  expect(res.body.boothsByStatus).toEqual({ available: 0, pending: 0, booked: 0 });
  expect(res.body.registrationsPerExpo).toEqual([]);
  expect(res.body.topSessions).toEqual([]);
  expect(res.body.topBooths).toEqual([]);
  expect(res.body.feedback).toEqual({ count: 0, averageRating: null });
});

test('counts real data correctly', async () => {
  const exhibitor = await makeUser('exhibitor', { companyName: 'GreenTech' });
  const attendee2 = await makeUser('attendee');
  const a1 = attendee.user._id;
  const a2 = attendee2.user._id;

  const tech = await makeExpo(admin.user, { title: 'Tech Expo', registeredAttendees: [a1, a2] });
  const food = await makeExpo(admin.user, { title: 'Food Fest', registeredAttendees: [a1] });
  await makeExpo(admin.user, { title: 'Empty Expo' });

  await Booth.create([
    { expo: tech._id, boothNumber: 'A1', status: 'booked', exhibitor: exhibitor.user._id, views: 12 },
    { expo: tech._id, boothNumber: 'A2', status: 'pending', exhibitor: exhibitor.user._id, views: 3 },
    { expo: food._id, boothNumber: 'F1', views: 7 },
  ]);

  await Session.create([
    session(tech, 'AI Talk', [a1, a2]),
    session(tech, 'Web Talk', [a1]),
    session(food, 'Cooking', []),
  ]);

  await Feedback.create([
    { user: a1, rating: 5, comment: 'Great' },
    { user: a2, expo: tech._id, rating: 4, comment: 'Good' },
    { user: a2, rating: 4, comment: 'Ok', type: 'issue' },
  ]);

  const res = await getAnalytics(admin);
  const body = res.body;

  expect(res.status).toBe(200);
  expect(body.usersByRole).toEqual({ admin: 1, exhibitor: 1, attendee: 2 });
  expect(body.registrationsPerExpo.map((e) => [e.title, e.registrations])).toEqual([
    ['Tech Expo', 2], ['Food Fest', 1], ['Empty Expo', 0],
  ]);
  expect(body.boothsByStatus).toEqual({ available: 1, pending: 1, booked: 1 });

  expect(body.topSessions.map((s) => [s.title, s.bookmarks])).toEqual([
    ['AI Talk', 2], ['Web Talk', 1], ['Cooking', 0],
  ]);
  expect(body.topSessions[0].expo.title).toBe('Tech Expo');
  // The list of attendee ids is NOT sent, only the count
  expect(body.topSessions[0].registeredAttendees).toBeUndefined();

  expect(body.topBooths.map((b) => [b.boothNumber, b.views])).toEqual([
    ['A1', 12], ['F1', 7], ['A2', 3],
  ]);
  expect(body.topBooths[0].exhibitor.companyName).toBe('GreenTech');
  expect(body.topBooths[0].expo.title).toBe('Tech Expo');

  expect(body.feedback).toEqual({ count: 3, averageRating: 4.3 });
});

test('only the top 5 sessions are returned', async () => {
  const expo = await makeExpo(admin.user);
  await Session.create([1, 2, 3, 4, 5, 6, 7].map((n) => session(expo, `Talk ${n}`)));

  const res = await getAnalytics(admin);
  expect(res.body.topSessions).toHaveLength(5);
});

test('old expo without a registeredAttendees list counts as 0 (no crash)', async () => {
  const expo = await makeExpo(admin.user);
  await Expo.collection.updateOne({ _id: expo._id }, { $unset: { registeredAttendees: '' } });

  const res = await getAnalytics(admin);
  expect(res.status).toBe(200);
  expect(res.body.registrationsPerExpo[0].registrations).toBe(0);
});

test('attendee → 403, no token → 401', async () => {
  const a = await getAnalytics(attendee);
  const b = await request(app).get('/api/admin/analytics');
  expect(a.status).toBe(403);
  expect(b.status).toBe(401);
});
