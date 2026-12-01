// T15: server checks used by the admin "Manage Expos" page
const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');
const Booth = require('../models/Booth');

let admin, exhibitor, expo;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  exhibitor = await makeUser('exhibitor');
  expo = await makeExpo(admin.user); // 2026-12-10 → 2026-12-12
});

const newExpo = {
  title: 'Food Fest', description: 'Food', theme: 'Food', location: 'Lahore',
  startDate: '2027-01-05', endDate: '2027-01-06',
};

describe('expo dates', () => {
  test('create with end before start → 400', async () => {
    const res = await request(app).post('/api/expos').set(admin.auth)
      .send({ ...newExpo, startDate: '2027-01-06', endDate: '2027-01-05' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/end date/i);
  });

  test('create with a bad date → 400', async () => {
    const res = await request(app).post('/api/expos').set(admin.auth)
      .send({ ...newExpo, startDate: 'hello' });
    expect(res.status).toBe(400);
  });

  test('one-day expo (same start and end) → 201', async () => {
    const res = await request(app).post('/api/expos').set(admin.auth)
      .send({ ...newExpo, endDate: newExpo.startDate });
    expect(res.status).toBe(201);
  });

  test('edit only the end date to before the saved start → 400, nothing saved', async () => {
    const res = await request(app).put(`/api/expos/${expo._id}`).set(admin.auth)
      .send({ endDate: '2026-12-01' });
    expect(res.status).toBe(400);
    const again = await request(app).get(`/api/expos/${expo._id}`);
    expect(again.body.endDate).toBe('2026-12-12');
  });
});

describe('POST /api/booths', () => {
  test('admin adds a booth → 201', async () => {
    const res = await request(app).post('/api/booths').set(admin.auth)
      .send({ expo: expo._id, boothNumber: 'A1', floorSection: 'Hall A', size: '10x10 ft' });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('available');
  });

  test('unknown expo → 404', async () => {
    const res = await request(app).post('/api/booths').set(admin.auth)
      .send({ expo: '64b000000000000000000000', boothNumber: 'A1' });
    expect(res.status).toBe(404);
  });

  test('same number twice in one expo → 400 (also with spaces)', async () => {
    await Booth.create({ expo: expo._id, boothNumber: 'A1' });
    const res = await request(app).post('/api/booths').set(admin.auth)
      .send({ expo: expo._id, boothNumber: ' A1 ' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/already exists/);
  });

  test('same number in a different expo is fine', async () => {
    const other = await makeExpo(admin.user, { title: 'Other' });
    await Booth.create({ expo: other._id, boothNumber: 'A1' });
    const res = await request(app).post('/api/booths').set(admin.auth)
      .send({ expo: expo._id, boothNumber: 'A1' });
    expect(res.status).toBe(201);
  });

  test('exhibitor cannot add booths → 403', async () => {
    const res = await request(app).post('/api/booths').set(exhibitor.auth)
      .send({ expo: expo._id, boothNumber: 'Z9' });
    expect(res.status).toBe(403);
  });
});

describe('PUT /api/booths/:id rename', () => {
  test('rename to a number already used in the expo → 400; own number is fine', async () => {
    await Booth.create({ expo: expo._id, boothNumber: 'A1' });
    const b2 = await Booth.create({ expo: expo._id, boothNumber: 'A2' });

    const clash = await request(app).put(`/api/booths/${b2._id}`).set(admin.auth).send({ boothNumber: 'A1' });
    expect(clash.status).toBe(400);

    const same = await request(app).put(`/api/booths/${b2._id}`).set(admin.auth)
      .send({ boothNumber: 'A2', size: '20x10 ft' });
    expect(same.status).toBe(200);
    expect(same.body.size).toBe('20x10 ft');
  });
});
