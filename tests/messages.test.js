const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser } = require('./helpers');
const app = require('../server');
const Message = require('../models/Message');

let admin, exhibitor, exhibitor2, attendee, attendee2;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  exhibitor = await makeUser('exhibitor', { companyName: 'GreenTech' });
  exhibitor2 = await makeUser('exhibitor', { companyName: 'FreshBite' });
  attendee = await makeUser('attendee');
  attendee2 = await makeUser('attendee');
});

const send = (from, to, text) =>
  request(app).post('/api/messages').set(from.auth).send({ to: to.user._id, text });

describe('POST /api/messages', () => {
  test('all allowed pairs work (attendee↔exhibitor, exhibitor↔admin, exhibitor↔exhibitor)', async () => {
    const results = await Promise.all([
      send(attendee, exhibitor, 'Hi, price list?'),
      send(exhibitor, attendee, 'Sure!'),
      send(exhibitor, admin, 'Booth question'),
      send(admin, exhibitor, 'Approved'),
      send(exhibitor, exhibitor2, 'Partner?'),
    ]);

    results.forEach((res) => expect(res.status).toBe(201));
    expect(results[0].body.from).toBe(String(attendee.user._id));
    expect(results[0].body.read).toBe(false);
  });

  test('attendee → attendee and attendee → admin are blocked (403)', async () => {
    const a = await send(attendee, attendee2, 'Hey');
    const b = await send(attendee, admin, 'Hey');

    expect(a.status).toBe(403);
    expect(b.status).toBe(403);
    expect(await Message.countDocuments()).toBe(0);
  });

  test('empty text, too long text, or messaging yourself → 400', async () => {
    const empty = await send(exhibitor, admin, '   ');
    const long = await send(exhibitor, admin, 'x'.repeat(2001));
    const self = await send(exhibitor, exhibitor, 'Me');

    expect(empty.status).toBe(400);
    expect(long.status).toBe(400);
    expect(self.status).toBe(400);
  });

  test('unknown or suspended receiver → 404, bad id → 400', async () => {
    const suspended = await makeUser('exhibitor', { isActive: false });

    const a = await request(app).post('/api/messages').set(attendee.auth)
      .send({ to: '64b000000000000000000000', text: 'Hi' });
    const b = await send(attendee, suspended, 'Hi');
    const c = await request(app).post('/api/messages').set(attendee.auth)
      .send({ to: 'not-an-id', text: 'Hi' });

    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
    expect(c.status).toBe(400);
  });

  test('no token → 401', async () => {
    const res = await request(app).post('/api/messages').send({ to: admin.user._id, text: 'Hi' });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/messages/threads', () => {
  test('one row per person, newest first, with unread count', async () => {
    await send(attendee, exhibitor, 'First');
    await send(attendee, exhibitor, 'Second');
    await send(exhibitor, admin, 'To admin');

    const res = await request(app).get('/api/messages/threads').set(exhibitor.auth);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);

    // Newest conversation first: the one with the admin
    expect(res.body[0].user.role).toBe('admin');
    expect(res.body[0].unread).toBe(0); // I sent it, so nothing unread

    expect(res.body[1].user._id).toBe(String(attendee.user._id));
    expect(res.body[1].lastMessage.text).toBe('Second');
    expect(res.body[1].unread).toBe(2);
    // Only safe contact fields
    expect(res.body[1].user.email).toBeUndefined();
    expect(res.body[1].user.password).toBeUndefined();
  });

  test("other people's conversations are not in my list", async () => {
    await send(attendee, exhibitor, 'Private');
    const res = await request(app).get('/api/messages/threads').set(exhibitor2.auth);
    expect(res.body).toEqual([]);
  });
});

describe('GET /api/messages/with/:userId', () => {
  test('shows the conversation oldest first and marks it as read', async () => {
    await send(attendee, exhibitor, 'Hi');
    await send(exhibitor, attendee, 'Hello');
    await send(attendee, exhibitor, 'Price?');
    await send(exhibitor2, exhibitor, 'Not in this chat');

    const res = await request(app)
      .get(`/api/messages/with/${attendee.user._id}`).set(exhibitor.auth);

    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('attendee user');
    expect(res.body.messages.map((m) => m.text)).toEqual(['Hi', 'Hello', 'Price?']);

    const threads = await request(app).get('/api/messages/threads').set(exhibitor.auth);
    const withAttendee = threads.body.find((t) => t.user._id === String(attendee.user._id));
    const withExhibitor2 = threads.body.find((t) => t.user._id === String(exhibitor2.user._id));
    expect(withAttendee.unread).toBe(0);
    expect(withExhibitor2.unread).toBe(1); // a different chat stays unread
  });

  test('opening a chat does NOT mark my own sent messages as read', async () => {
    await send(attendee, exhibitor, 'Hi');
    await request(app).get(`/api/messages/with/${exhibitor.user._id}`).set(attendee.auth);

    const msg = await Message.findOne({ text: 'Hi' });
    expect(msg.read).toBe(false);
  });

  test('unknown user → 404, bad id → 400', async () => {
    const a = await request(app).get('/api/messages/with/64b000000000000000000000').set(attendee.auth);
    const b = await request(app).get('/api/messages/with/not-an-id').set(attendee.auth);
    expect(a.status).toBe(404);
    expect(b.status).toBe(400);
  });
});

describe('GET /api/messages/contacts', () => {
  const contacts = (who, q = '') =>
    request(app).get(`/api/messages/contacts${q ? `?q=${encodeURIComponent(q)}` : ''}`).set(who.auth);

  test('attendee and admin see only exhibitors (not themselves, not suspended)', async () => {
    await makeUser('exhibitor', { companyName: 'Hidden', isActive: false });

    for (const who of [attendee, admin]) {
      const res = await contacts(who);
      expect(res.status).toBe(200);
      expect(res.body.map((u) => u.companyName).sort()).toEqual(['FreshBite', 'GreenTech']);
      expect(res.body[0].email).toBeUndefined();
      expect(res.body[0].password).toBeUndefined();
    }
  });

  test('exhibitor sees every role except themselves', async () => {
    const res = await contacts(exhibitor);
    const ids = res.body.map((u) => u._id);
    expect(ids).toHaveLength(4);
    expect(ids).not.toContain(String(exhibitor.user._id));
    expect(res.body.map((u) => u.role).sort()).toEqual(['admin', 'attendee', 'attendee', 'exhibitor']);
  });

  test('search by company or name, regex characters are safe', async () => {
    const byCompany = await contacts(attendee, 'fresh');
    const byName = await contacts(exhibitor, 'admin');
    const weird = await contacts(attendee, '.*(');

    expect(byCompany.body.map((u) => u.companyName)).toEqual(['FreshBite']);
    expect(byName.body.map((u) => u.role)).toEqual(['admin']);
    expect(weird.status).toBe(200);
    expect(weird.body).toEqual([]);
  });

  test('no token → 401', async () => {
    const res = await request(app).get('/api/messages/contacts');
    expect(res.status).toBe(401);
  });
});
