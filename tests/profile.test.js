const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');
const Booth = require('../models/Booth');

let exhibitor, attendee;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  exhibitor = await makeUser('exhibitor', { companyName: 'GreenTech' });
  attendee = await makeUser('attendee');
});

const profile = {
  description: 'Solar products',
  phone: '+92 300 1234567',
  website: 'https://greentech.pk',
  logoUrl: 'https://res.cloudinary.com/demo/image/upload/logo.png',
  documents: [{ name: 'Brochure', url: 'https://res.cloudinary.com/demo/raw/upload/b.pdf' }],
  products: ['Solar panel', 'Smart meter'],
};

describe('PUT /api/users/profile', () => {
  test('exhibitor saves the full company profile (no password in reply)', async () => {
    const res = await request(app).put('/api/users/profile').set(exhibitor.auth).send(profile);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject(profile);
    expect(res.body.companyName).toBe('GreenTech'); // not sent, so not changed
    expect(res.body.password).toBeUndefined();
  });

  test('a field can be cleared with an empty value', async () => {
    await request(app).put('/api/users/profile').set(exhibitor.auth).send(profile);
    const res = await request(app).put('/api/users/profile').set(exhibitor.auth).send({ website: '' });

    expect(res.status).toBe(200);
    expect(res.body.website).toBe('');
  });

  test('role, email and approval cannot be changed here', async () => {
    const res = await request(app)
      .put('/api/users/profile').set(exhibitor.auth)
      .send({ role: 'admin', email: 'new@test.com', isApproved: true });

    expect(res.status).toBe(200);
    expect(res.body.role).toBe('exhibitor');
    expect(res.body.email).toBe(exhibitor.user.email);
  });

  test('attendee cannot set company fields', async () => {
    const res = await request(app)
      .put('/api/users/profile').set(attendee.auth)
      .send({ name: 'Sara', description: 'Not for attendees' });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Sara');
    expect(res.body.description).toBe('');
  });

  test('"javascript:" website → 400', async () => {
    const res = await request(app)
      .put('/api/users/profile').set(exhibitor.auth).send({ website: 'javascript:alert(1)' });
    expect(res.status).toBe(400);
  });

  test('document without a link, or products not a list → 400', async () => {
    const a = await request(app)
      .put('/api/users/profile').set(exhibitor.auth).send({ documents: [{ name: 'X' }] });
    const b = await request(app)
      .put('/api/users/profile').set(exhibitor.auth).send({ products: 'Solar' });

    expect(a.status).toBe(400);
    expect(b.status).toBe(400);
  });

  test('31 products, or a product name over 100 chars → 400 (T19)', async () => {
    const many = Array.from({ length: 31 }, (_, i) => `Product ${i}`);
    const a = await request(app).put('/api/users/profile').set(exhibitor.auth).send({ products: many });
    const b = await request(app).put('/api/users/profile').set(exhibitor.auth).send({ products: ['x'.repeat(101)] });

    expect(a.status).toBe(400);
    expect(a.body.message).toBe('You can add up to 30 products');
    expect(b.status).toBe(400);
  });

  test('company name over 100 chars → 400 with a clean message (T19)', async () => {
    const res = await request(app)
      .put('/api/users/profile').set(exhibitor.auth).send({ companyName: 'x'.repeat(101) });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Company name can be at most 100 characters');
  });

  test('saved profile comes back from GET /auth/me (T19)', async () => {
    await request(app).put('/api/users/profile').set(exhibitor.auth).send(profile);
    const res = await request(app).get('/api/auth/me').set(exhibitor.auth);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject(profile);
    expect(res.body.password).toBeUndefined();
  });

  test('no token → 401', async () => {
    const res = await request(app).put('/api/users/profile').send(profile);
    expect(res.status).toBe(401);
  });
});

describe('GET /api/exhibitors/:id', () => {
  test('shows the public profile and only booked booths', async () => {
    const admin = await makeUser('admin');
    const expo = await makeExpo(admin.user);
    await request(app).put('/api/users/profile').set(exhibitor.auth).send(profile);
    await Booth.create([
      { expo: expo._id, boothNumber: 'A1', status: 'booked', exhibitor: exhibitor.user._id },
      { expo: expo._id, boothNumber: 'A2', status: 'pending', exhibitor: exhibitor.user._id },
    ]);

    const res = await request(app).get(`/api/exhibitors/${exhibitor.user._id}`);

    expect(res.status).toBe(200);
    expect(res.body.exhibitor.companyName).toBe('GreenTech');
    expect(res.body.exhibitor.logoUrl).toBe(profile.logoUrl);
    // Private fields are hidden
    expect(res.body.exhibitor.password).toBeUndefined();
    expect(res.body.exhibitor.digitalPassId).toBeUndefined();
    expect(res.body.exhibitor.interests).toBeUndefined();
    // Pending booth is not public
    expect(res.body.booths.map((b) => b.boothNumber)).toEqual(['A1']);
    expect(res.body.booths[0].expo.title).toBe('Tech Expo');
  });

  test('unapproved exhibitor or an attendee id → 404', async () => {
    const pending = await makeUser('exhibitor', { isApproved: false });

    const a = await request(app).get(`/api/exhibitors/${pending.user._id}`);
    const b = await request(app).get(`/api/exhibitors/${attendee.user._id}`);

    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
  });

  test('bad id → 400', async () => {
    const res = await request(app).get('/api/exhibitors/not-an-id');
    expect(res.status).toBe(400);
  });

  test('search does not leak private fields', async () => {
    const res = await request(app).get('/api/exhibitors/search').query({ keyword: 'Green' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].digitalPassId).toBeUndefined();
    expect(res.body[0].password).toBeUndefined();
  });
});
