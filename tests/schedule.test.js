// T17: server checks used by the admin "Schedule Management" page
const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');
const Session = require('../models/Session');

let admin, attendee, expo;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  attendee = await makeUser('attendee');
  expo = await makeExpo(admin.user); // 2026-12-10 → 2026-12-12
});

const body = () => ({
  expo: String(expo._id), title: 'AI Talk', description: 'About AI', speakerName: 'Dr. A',
  topic: 'AI', hallLocation: 'Hall A', date: '2026-12-11', startTime: '10:00', endTime: '11:00',
});

describe('POST /api/sessions', () => {
  test('valid session → 201', async () => {
    const res = await request(app).post('/api/sessions').set(admin.auth).send(body());
    expect(res.status).toBe(201);
  });

  test('date outside the expo → 400', async () => {
    const res = await request(app).post('/api/sessions').set(admin.auth).send({ ...body(), date: '2026-12-20' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/between/);
  });

  test('end time before start → 400', async () => {
    const res = await request(app).post('/api/sessions').set(admin.auth).send({ ...body(), startTime: '14:00', endTime: '13:00' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/after start/);
  });

  test('bad time text → 400', async () => {
    const res = await request(app).post('/api/sessions').set(admin.auth).send({ ...body(), startTime: '25:00' });
    expect(res.status).toBe(400);
  });

  test('AM/PM times still work (old data format)', async () => {
    const res = await request(app).post('/api/sessions').set(admin.auth)
      .send({ ...body(), startTime: '11:00 AM', endTime: '12:30 PM' });
    expect(res.status).toBe(201);
  });

  test('unknown expo → 404', async () => {
    const res = await request(app).post('/api/sessions').set(admin.auth).send({ ...body(), expo: '64b000000000000000000000' });
    expect(res.status).toBe(404);
  });

  test('attendee → 403', async () => {
    const res = await request(app).post('/api/sessions').set(attendee.auth).send(body());
    expect(res.status).toBe(403);
  });
});

describe('PUT /api/sessions/:id', () => {
  test('change only the end time to before the saved start → 400, nothing saved', async () => {
    const s = await Session.create(body());
    const res = await request(app).put(`/api/sessions/${s._id}`).set(admin.auth).send({ endTime: '09:00' });
    expect(res.status).toBe(400);
    expect((await Session.findById(s._id)).endTime).toBe('11:00');
  });

  test('valid edit → 200', async () => {
    const s = await Session.create(body());
    const res = await request(app).put(`/api/sessions/${s._id}`).set(admin.auth).send({ title: 'New title', date: '2026-12-12' });
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('New title');
  });
});
