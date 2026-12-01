// T20: exhibitor requests a booth, then manages products + staff
const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');
const Booth = require('../models/Booth');

let admin, exhibitor, pendingExhibitor, other, expo, booth;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  exhibitor = await makeUser('exhibitor', { companyName: 'GreenTech' });
  pendingExhibitor = await makeUser('exhibitor', { isApproved: false });
  other = await makeUser('exhibitor');
  expo = await makeExpo(admin.user, { startDate: '2099-01-01', endDate: '2099-01-03' });
  booth = await Booth.create({ expo: expo._id, boothNumber: 'A1' });
});

const requestBooth = (user, body) =>
  request(app).put(`/api/booths/${booth._id}/request`).set(user.auth).send(body);

test('full flow: request → pending → admin approves → shows in /booths/mine as booked', async () => {
  const req = await requestBooth(exhibitor, { productsShowcase: 'Solar panels' });
  expect(req.status).toBe(200);
  expect(req.body.booth.status).toBe('pending');

  await request(app).patch(`/api/booths/${booth._id}/approve`).set(admin.auth).send({ status: 'booked' });

  const mine = await request(app).get('/api/booths/mine').set(exhibitor.auth);
  expect(mine.status).toBe(200);
  expect(mine.body).toHaveLength(1);
  expect(mine.body[0].status).toBe('booked');
  expect(mine.body[0].expo.title).toBe('Tech Expo');
});

test('request with no body works (no crash)', async () => {
  const res = await request(app).put(`/api/booths/${booth._id}/request`).set(exhibitor.auth);
  expect(res.status).toBe(200);
});

test('not-approved exhibitor → 403', async () => {
  const res = await requestBooth(pendingExhibitor, {});
  expect(res.status).toBe(403);
});

test('booth already requested → 400', async () => {
  await requestBooth(exhibitor, {});
  const res = await requestBooth(other, {});
  expect(res.status).toBe(400);
});

test('expo already ended → 400', async () => {
  const old = await makeExpo(admin.user, { title: 'Old', startDate: '2020-01-01', endDate: '2020-01-02' });
  const oldBooth = await Booth.create({ expo: old._id, boothNumber: 'Z1' });
  const res = await request(app).put(`/api/booths/${oldBooth._id}/request`).set(exhibitor.auth).send({});
  expect(res.status).toBe(400);
  expect(res.body.message).toMatch(/ended/);
});

test('too long products text → 400', async () => {
  const res = await requestBooth(exhibitor, { productsShowcase: 'x'.repeat(501) });
  expect(res.status).toBe(400);
});

describe('PUT /api/booths/:id/details', () => {
  beforeEach(async () => {
    await Booth.updateOne({ _id: booth._id }, { status: 'booked', exhibitor: exhibitor.user._id });
  });

  test('owner saves products + staff', async () => {
    const res = await request(app).put(`/api/booths/${booth._id}/details`).set(exhibitor.auth)
      .send({ productsShowcase: 'Chargers', staff: [{ name: 'Ali', role: 'Sales' }] });
    expect(res.status).toBe(200);
    expect(res.body.staff).toEqual([{ name: 'Ali', role: 'Sales' }]);
  });

  test('more than 20 staff → 400', async () => {
    const staff = Array.from({ length: 21 }, (_, i) => ({ name: `P${i}` }));
    const res = await request(app).put(`/api/booths/${booth._id}/details`).set(exhibitor.auth).send({ staff });
    expect(res.status).toBe(400);
  });

  test('staff without a name → 400', async () => {
    const res = await request(app).put(`/api/booths/${booth._id}/details`).set(exhibitor.auth).send({ staff: [{ role: 'x' }] });
    expect(res.status).toBe(400);
  });

  test('another exhibitor → 403', async () => {
    const res = await request(app).put(`/api/booths/${booth._id}/details`).set(other.auth).send({ productsShowcase: 'Hack' });
    expect(res.status).toBe(403);
  });
});
