const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');
const Feedback = require('../models/Feedback');

let admin, attendee, exhibitor, expo;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  attendee = await makeUser('attendee');
  exhibitor = await makeUser('exhibitor');
  expo = await makeExpo(admin.user);
});

const send = (who, body) => request(app).post('/api/feedback').set(who.auth).send(body);

describe('POST /api/feedback', () => {
  test('attendee reports an issue about an expo', async () => {
    const res = await send(attendee, { expo: expo._id, type: 'issue', rating: 2, comment: 'Map is slow' });

    expect(res.status).toBe(201);
    expect(res.body.feedback.type).toBe('issue');
    expect(res.body.feedback.expo).toBe(String(expo._id));
  });

  test('exhibitor sends a general suggestion without an expo (type defaults to suggestion)', async () => {
    const res = await send(exhibitor, { rating: 5, comment: 'Add dark mode' });

    expect(res.status).toBe(201);
    expect(res.body.feedback.type).toBe('suggestion');
    expect(res.body.feedback.expo).toBeNull();
  });

  test('user cannot write the admin reply themselves', async () => {
    const res = await send(attendee, { rating: 4, comment: 'Nice', adminReply: 'Fake reply' });
    expect(res.status).toBe(201);
    expect(res.body.feedback.adminReply).toBe('');
  });

  test('wrong type, rating out of range, or missing comment → 400', async () => {
    const a = await send(attendee, { type: 'complaint', rating: 3, comment: 'x' });
    const b = await send(attendee, { rating: 9, comment: 'x' });
    const c = await send(attendee, { rating: 3 });

    expect(a.status).toBe(400);
    expect(b.status).toBe(400);
    expect(c.status).toBe(400);
    expect(await Feedback.countDocuments()).toBe(0);
  });

  test('expo that does not exist → 404, bad expo id → 400', async () => {
    const a = await send(attendee, { expo: '64b000000000000000000000', rating: 3, comment: 'x' });
    const b = await send(attendee, { expo: 'not-an-id', rating: 3, comment: 'x' });
    expect(a.status).toBe(404);
    expect(b.status).toBe(400);
  });

  test('no token → 401', async () => {
    const res = await request(app).post('/api/feedback').send({ rating: 3, comment: 'x' });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/feedback/mine', () => {
  test('shows only my feedback, newest first, with the admin reply', async () => {
    const first = await send(attendee, { expo: expo._id, rating: 3, comment: 'First' });
    await send(attendee, { rating: 4, comment: 'Second' });
    await send(exhibitor, { rating: 5, comment: 'Not mine' });

    await request(app)
      .patch(`/api/feedback/${first.body.feedback._id}/reply`).set(admin.auth)
      .send({ adminReply: 'Thanks, fixed!' });

    const res = await request(app).get('/api/feedback/mine').set(attendee.auth);

    expect(res.status).toBe(200);
    expect(res.body.map((f) => f.comment)).toEqual(['Second', 'First']);
    expect(res.body[1].adminReply).toBe('Thanks, fixed!');
    expect(res.body[1].expo.title).toBe('Tech Expo');
  });

  test('no token → 401', async () => {
    const res = await request(app).get('/api/feedback/mine');
    expect(res.status).toBe(401);
  });
});

describe('Admin list + reply', () => {
  test('admin sees all feedback; others get 403', async () => {
    await send(attendee, { rating: 3, comment: 'A' });
    await send(exhibitor, { rating: 4, comment: 'B' });

    const ok = await request(app).get('/api/feedback').set(admin.auth);
    const no = await request(app).get('/api/feedback').set(attendee.auth);

    expect(ok.status).toBe(200);
    expect(ok.body).toHaveLength(2);
    expect(no.status).toBe(403);
  });

  test('empty reply → 400', async () => {
    const fb = await send(attendee, { rating: 3, comment: 'A' });
    const res = await request(app)
      .patch(`/api/feedback/${fb.body.feedback._id}/reply`).set(admin.auth).send({ adminReply: '' });
    expect(res.status).toBe(400);
  });

  test('reply over 2000 characters → 400 (T18)', async () => {
    const fb = await send(attendee, { rating: 3, comment: 'A' });
    const res = await request(app)
      .patch(`/api/feedback/${fb.body.feedback._id}/reply`).set(admin.auth).send({ adminReply: 'x'.repeat(2001) });
    expect(res.status).toBe(400);
  });

  test('admin can change a reply later (T18)', async () => {
    const fb = await send(attendee, { rating: 3, comment: 'A' });
    const url = `/api/feedback/${fb.body.feedback._id}/reply`;
    await request(app).patch(url).set(admin.auth).send({ adminReply: 'First' });
    const res = await request(app).patch(url).set(admin.auth).send({ adminReply: 'Second' });
    expect(res.status).toBe(200);
    expect(res.body.feedback.adminReply).toBe('Second');
  });
});
