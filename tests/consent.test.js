// T25: register needs privacy consent; the server saves consentAt
const request = require('supertest');
const { startDB, stopDB, clearDB } = require('./helpers');
const app = require('../server');
const User = require('../models/User');

beforeAll(startDB);
afterAll(stopDB);
beforeEach(clearDB);

const newUser = (extra = {}) => ({
  name: 'Sana', email: 'sana@test.com', password: 'password123', ...extra,
});

test('consent: true → 201 and consentAt saved with server time', async () => {
  const before = Date.now();
  const res = await request(app).post('/api/auth/register').send(newUser({ consent: true }));

  expect(res.status).toBe(201);
  const user = await User.findOne({ email: 'sana@test.com' });
  expect(user.consentAt).toBeInstanceOf(Date);
  expect(user.consentAt.getTime()).toBeGreaterThanOrEqual(before);
});

test('client cannot pick its own consentAt date', async () => {
  await request(app).post('/api/auth/register')
    .send(newUser({ consent: true, consentAt: '2000-01-01' }));

  const user = await User.findOne({ email: 'sana@test.com' });
  expect(user.consentAt.getFullYear()).not.toBe(2000);
});

test('no consent → 400 and no user saved', async () => {
  const res = await request(app).post('/api/auth/register').send(newUser());

  expect(res.status).toBe(400);
  expect(res.body.message).toMatch(/Privacy Policy/);
  expect(await User.countDocuments()).toBe(0);
});

test.each([false, 'yes', 'true', 1, {}])('consent = %p → 400', async (value) => {
  const res = await request(app).post('/api/auth/register').send(newUser({ consent: value }));
  expect(res.status).toBe(400);
});
