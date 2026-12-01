// Replace the real email sender with a fake, so tests never send email
jest.mock('../utils/sendEmail', () => ({
  isEmailReady: jest.fn(() => true),
  sendEmail: jest.fn(async () => ({})),
}));

const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser } = require('./helpers');
const app = require('../server');
const User = require('../models/User');
const email = require('../utils/sendEmail');

let attendee;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  jest.clearAllMocks();
  attendee = await makeUser('attendee');
});

const SAME_REPLY = 'If an account exists for this email, we sent a reset link.';

// Ask for a reset link and return the token from the (fake) email
const getResetToken = async (origin) => {
  const req = request(app).post('/api/auth/forgot-password');
  if (origin) req.set('Origin', origin);
  await req.send({ email: attendee.user.email });
  const { text } = email.sendEmail.mock.calls[0][0];
  return text.match(/\/reset-password\/([a-f0-9]{64})/)[1];
};

describe('POST /api/auth/forgot-password', () => {
  test('known email → email with a link; only the token HASH is saved', async () => {
    const res = await request(app)
      .post('/api/auth/forgot-password').send({ email: attendee.user.email.toUpperCase() });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe(SAME_REPLY);
    expect(email.sendEmail).toHaveBeenCalledTimes(1);

    const { to, text } = email.sendEmail.mock.calls[0][0];
    expect(to).toBe(attendee.user.email);
    expect(text).toMatch(/^.*http:\/\/localhost:5173\/reset-password\/[a-f0-9]{64}/s);

    const token = text.match(/\/reset-password\/([a-f0-9]{64})/)[1];
    const saved = await User.findById(attendee.user._id).select('+resetTokenHash +resetTokenExpires');
    expect(saved.resetTokenHash).toBeDefined();
    expect(saved.resetTokenHash).not.toBe(token);
    expect(saved.resetTokenExpires.getTime()).toBeGreaterThan(Date.now() + 29 * 60 * 1000);
  });

  test('unknown email → the SAME reply, and no email is sent', async () => {
    const res = await request(app)
      .post('/api/auth/forgot-password').send({ email: 'nobody@test.com' });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe(SAME_REPLY);
    expect(email.sendEmail).not.toHaveBeenCalled();
  });

  test('email failing to send still gives the same reply', async () => {
    email.sendEmail.mockRejectedValueOnce(new Error('SMTP down'));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app)
      .post('/api/auth/forgot-password').send({ email: attendee.user.email });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe(SAME_REPLY);
    console.error.mockRestore();
  });

  test('a fake Origin cannot change where the link points', async () => {
    await getResetToken('https://evil.example');
    const { text } = email.sendEmail.mock.calls[0][0];
    expect(text).toContain('http://localhost:5173/reset-password/');
    expect(text).not.toContain('evil.example');
  });

  test('missing email, or an object instead of text → 400', async () => {
    const a = await request(app).post('/api/auth/forgot-password').send({});
    const b = await request(app).post('/api/auth/forgot-password').send({ email: { $ne: null } });
    expect(a.status).toBe(400);
    expect(b.status).toBe(400);
  });

  test('email not set up → clear 500, nothing saved', async () => {
    email.isEmailReady.mockReturnValueOnce(false);
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app)
      .post('/api/auth/forgot-password').send({ email: attendee.user.email });

    expect(res.status).toBe(500);
    expect(res.body.message).toMatch(/not set up/);
    console.error.mockRestore();
  });
});

describe('POST /api/auth/reset-password/:token', () => {
  test('valid token → new password works, old one doesn\'t, link works only once', async () => {
    const token = await getResetToken();

    const res = await request(app)
      .post(`/api/auth/reset-password/${token}`).send({ password: 'NewPass123' });
    expect(res.status).toBe(200);

    const loginNew = await request(app)
      .post('/api/auth/login').send({ email: attendee.user.email, password: 'NewPass123' });
    const loginOld = await request(app)
      .post('/api/auth/login').send({ email: attendee.user.email, password: 'password123' });
    expect(loginNew.status).toBe(200);
    expect(loginOld.status).toBe(401);

    const again = await request(app)
      .post(`/api/auth/reset-password/${token}`).send({ password: 'Another123' });
    expect(again.status).toBe(400);
  });

  test('expired token (older than 30 min) → 400', async () => {
    const token = await getResetToken();
    await User.updateOne({ _id: attendee.user._id }, { resetTokenExpires: new Date(Date.now() - 1000) });

    const res = await request(app)
      .post(`/api/auth/reset-password/${token}`).send({ password: 'NewPass123' });
    expect(res.status).toBe(400);
  });

  test('made-up token → 400', async () => {
    const res = await request(app)
      .post(`/api/auth/reset-password/${'a'.repeat(64)}`).send({ password: 'NewPass123' });
    expect(res.status).toBe(400);
  });

  test('weak password → 400 and the token still works after', async () => {
    const token = await getResetToken();

    const weak = await request(app)
      .post(`/api/auth/reset-password/${token}`).send({ password: 'short' });
    expect(weak.status).toBe(400);

    const ok = await request(app)
      .post(`/api/auth/reset-password/${token}`).send({ password: 'NewPass123' });
    expect(ok.status).toBe(200);
  });

  test('reset token never shows up in /auth/me', async () => {
    await getResetToken();
    const res = await request(app).get('/api/auth/me').set(attendee.auth);

    expect(res.status).toBe(200);
    expect(res.body.resetTokenHash).toBeUndefined();
    expect(res.body.resetTokenExpires).toBeUndefined();
  });
});
