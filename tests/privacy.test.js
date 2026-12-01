// T13a: public expo/session lists must not leak who registered or bookmarked
const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');
const Session = require('../models/Session');

let admin, a1, a2, expo;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  a1 = await makeUser('attendee');
  a2 = await makeUser('attendee');
  expo = await makeExpo(admin.user, { registeredAttendees: [a1.user._id, a2.user._id] });
  await Session.create({
    expo: expo._id, title: 'AI Talk', description: 'x', speakerName: 'Dr. A', topic: 'AI',
    hallLocation: 'Hall A', date: '2026-12-10', startTime: '10:00', endTime: '11:00',
    registeredAttendees: [a1.user._id],
  });
});

test('GET /expos → attendeeCount, no attendee IDs, no admin email', async () => {
  const res = await request(app).get('/api/expos');
  expect(res.status).toBe(200);
  expect(res.body[0].attendeeCount).toBe(2);
  expect(res.body[0].registeredAttendees).toBeUndefined();
  expect(res.body[0].createdBy.name).toBeDefined();
  expect(res.body[0].createdBy.email).toBeUndefined();
});

test('GET /expos/:id → attendeeCount, no attendee IDs, no admin email', async () => {
  const res = await request(app).get(`/api/expos/${expo._id}`);
  expect(res.status).toBe(200);
  expect(res.body.attendeeCount).toBe(2);
  expect(res.body.registeredAttendees).toBeUndefined();
  expect(res.body.createdBy.email).toBeUndefined();
});

test('expo with nobody registered → attendeeCount 0', async () => {
  const empty = await makeExpo(admin.user, { title: 'Empty Expo' });
  const res = await request(app).get(`/api/expos/${empty._id}`);
  expect(res.body.attendeeCount).toBe(0);
});

test('GET /sessions → bookmarkCount, no attendee IDs', async () => {
  const res = await request(app).get('/api/sessions').query({ expoId: String(expo._id) });
  expect(res.status).toBe(200);
  expect(res.body).toHaveLength(1);
  expect(res.body[0].bookmarkCount).toBe(1);
  expect(res.body[0].registeredAttendees).toBeUndefined();
  expect(res.body[0].expo.title).toBe('Tech Expo');
});

test('bad expo id → 400, unknown expo id → 404 (still work after change)', async () => {
  expect((await request(app).get('/api/expos/123')).status).toBe(400);
  expect((await request(app).get('/api/expos/6b0108567a11c9eb4559f000')).status).toBe(404);
});

test('bookmark + my-schedule → no attendee ID lists (T22)', async () => {
  const session = await Session.findOne({ title: 'AI Talk' });
  const add = await request(app).post(`/api/attendee/bookmark-session/${session._id}`).set(a2.auth);
  expect(add.status).toBe(200);
  expect(add.body.session.bookmarkCount).toBe(2);
  expect(add.body.session.registeredAttendees).toBeUndefined();

  const mine = await request(app).get('/api/attendee/my-schedule').set(a2.auth);
  expect(mine.status).toBe(200);
  expect(mine.body.mySessions).toHaveLength(1);
  expect(mine.body.mySessions[0].registeredAttendees).toBeUndefined();
  expect(mine.body.mySessions[0].expo.title).toBe('Tech Expo');
});
