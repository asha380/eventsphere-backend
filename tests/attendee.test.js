const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');

let admin, attendee, attendee2, exhibitor;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  attendee = await makeUser('attendee');
  attendee2 = await makeUser('attendee');
  exhibitor = await makeUser('exhibitor');
});

const register = (who, expo) =>
  request(app).post(`/api/attendee/register-expo/${expo._id}`).set(who.auth);

describe('POST /api/attendee/register-expo/:expoId', () => {
  test('attendee registers once; the second time → 400', async () => {
    const expo = await makeExpo(admin.user);

    const first = await register(attendee, expo);
    const again = await register(attendee, expo);

    expect(first.status).toBe(200);
    expect(first.body.digitalPassId).toBe(attendee.user.digitalPassId);
    expect(again.status).toBe(400);
  });

  test('exhibitor cannot register as an attendee (403)', async () => {
    const expo = await makeExpo(admin.user);
    const res = await register(exhibitor, expo);
    expect(res.status).toBe(403);
  });
});

describe('GET /api/attendee/my-expos', () => {
  test('shows only the expos I registered for, soonest first', async () => {
    const later = await makeExpo(admin.user, { title: 'Later Expo', startDate: '2027-02-01' });
    const sooner = await makeExpo(admin.user, { title: 'Sooner Expo', startDate: '2026-12-01' });
    const other = await makeExpo(admin.user, { title: 'Not Mine' });

    await register(attendee, later);
    await register(attendee, sooner);
    await register(attendee2, other);
    await register(attendee2, later);

    const res = await request(app).get('/api/attendee/my-expos').set(attendee.auth);

    expect(res.status).toBe(200);
    expect(res.body.map((e) => e.title)).toEqual(['Sooner Expo', 'Later Expo']);
    // Other attendees' IDs are never sent
    expect(res.body[1].registeredAttendees).toBeUndefined();
  });

  test('not registered anywhere → empty list', async () => {
    await makeExpo(admin.user);
    const res = await request(app).get('/api/attendee/my-expos').set(attendee.auth);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('exhibitor → 403, no token → 401', async () => {
    const a = await request(app).get('/api/attendee/my-expos').set(exhibitor.auth);
    const b = await request(app).get('/api/attendee/my-expos');
    expect(a.status).toBe(403);
    expect(b.status).toBe(401);
  });
});
