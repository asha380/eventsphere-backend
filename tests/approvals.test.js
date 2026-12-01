// T16: server rules used by the admin "Exhibitor Approvals" page
const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');
const User = require('../models/User');
const Booth = require('../models/Booth');

let admin, approved, pending, attendee, expo;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  approved = await makeUser('exhibitor', { companyName: 'GreenTech' });
  pending = await makeUser('exhibitor', { companyName: 'NewCo', isApproved: false });
  attendee = await makeUser('attendee');
  expo = await makeExpo(admin.user);
});

describe('GET /api/users', () => {
  test('?role=exhibitor → only exhibitors, no password or reset token', async () => {
    await User.updateOne({ _id: pending.user._id }, { resetTokenHash: 'abc', resetTokenExpires: new Date() });
    const res = await request(app).get('/api/users').query({ role: 'exhibitor' }).set(admin.auth);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body.every((u) => u.role === 'exhibitor')).toBe(true);
    res.body.forEach((u) => {
      expect(u.password).toBeUndefined();
      expect(u.resetTokenHash).toBeUndefined();
      expect(u.resetTokenExpires).toBeUndefined();
    });
  });

  test('unknown role → 400', async () => {
    const res = await request(app).get('/api/users').query({ role: 'boss' }).set(admin.auth);
    expect(res.status).toBe(400);
  });

  test('exhibitor cannot list users → 403', async () => {
    const res = await request(app).get('/api/users').set(approved.auth);
    expect(res.status).toBe(403);
  });
});

describe('PATCH /api/users/:id/status', () => {
  test('approve a pending exhibitor; no reset token in the reply', async () => {
    await User.updateOne({ _id: pending.user._id }, { resetTokenHash: 'abc' });
    const res = await request(app).patch(`/api/users/${pending.user._id}/status`).set(admin.auth).send({ isApproved: true });
    expect(res.status).toBe(200);
    expect(res.body.user.isApproved).toBe(true);
    expect(res.body.user.resetTokenHash).toBeUndefined();
  });

  test('reject (deactivate) → that exhibitor can no longer log in', async () => {
    await request(app).patch(`/api/users/${pending.user._id}/status`).set(admin.auth).send({ isApproved: false, isActive: false });
    const login = await request(app).post('/api/auth/login').send({ email: pending.user.email, password: 'password123' });
    expect(login.status).toBe(403);
  });

  test('admin account cannot be changed → 400', async () => {
    const res = await request(app).patch(`/api/users/${admin.user._id}/status`).set(admin.auth).send({ isActive: false });
    expect(res.status).toBe(400);
    expect((await User.findById(admin.user._id)).isActive).toBe(true);
  });
});

describe('booth approve / assign rules', () => {
  test('approve with a strange status → 400, booth stays pending', async () => {
    const booth = await Booth.create({ expo: expo._id, boothNumber: 'A1', status: 'pending', exhibitor: approved.user._id });
    const res = await request(app).patch(`/api/booths/${booth._id}/approve`).set(admin.auth).send({ status: 'pending' });
    expect(res.status).toBe(400);
    expect((await Booth.findById(booth._id)).status).toBe('pending');
  });

  test('reject → available and exhibitor removed', async () => {
    const booth = await Booth.create({ expo: expo._id, boothNumber: 'A1', status: 'pending', exhibitor: approved.user._id });
    const res = await request(app).patch(`/api/booths/${booth._id}/approve`).set(admin.auth).send({ status: 'available' });
    expect(res.status).toBe(200);
    expect(res.body.booth.status).toBe('available');
    expect(res.body.booth.exhibitor).toBeNull();
  });

  test('assign booth to a NOT approved exhibitor → 400', async () => {
    const booth = await Booth.create({ expo: expo._id, boothNumber: 'A2' });
    const res = await request(app).put(`/api/booths/${booth._id}`).set(admin.auth).send({ exhibitor: pending.user._id });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/approve/i);
  });

  test('assign booth to an approved exhibitor → booked', async () => {
    const booth = await Booth.create({ expo: expo._id, boothNumber: 'A3' });
    const res = await request(app).put(`/api/booths/${booth._id}`).set(admin.auth).send({ exhibitor: approved.user._id });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('booked');
  });
});
