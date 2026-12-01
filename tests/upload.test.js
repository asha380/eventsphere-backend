// Replace the real Cloudinary upload with a fake, so tests never upload files
jest.mock('../config/cloudinary', () => ({
  isCloudinaryReady: jest.fn(() => true),
  uploadBuffer: jest.fn(async () => ({
    secure_url: 'https://res.cloudinary.com/demo/image/upload/fake.png',
  })),
}));

const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser } = require('./helpers');
const app = require('../server');
const cloudinary = require('../config/cloudinary');

// Tiny fake files: only the first bytes ("magic numbers") matter
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF = Buffer.from('%PDF-1.4 test');
const SVG = Buffer.from('<svg onload="alert(1)"></svg>');

let exhibitor, attendee;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  jest.clearAllMocks();
  exhibitor = await makeUser('exhibitor');
  attendee = await makeUser('attendee');
});

describe('POST /api/upload', () => {
  test('exhibitor uploads a PNG logo → Cloudinary link', async () => {
    const res = await request(app)
      .post('/api/upload').set(exhibitor.auth)
      .attach('file', PNG, 'logo.png');

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      url: 'https://res.cloudinary.com/demo/image/upload/fake.png',
      name: 'logo.png',
      type: 'image',
    });
    expect(cloudinary.uploadBuffer).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({ resource_type: 'image' })
    );
  });

  test('PDF is uploaded as a document (raw)', async () => {
    const res = await request(app)
      .post('/api/upload').set(exhibitor.auth)
      .attach('file', PDF, 'brochure.pdf');

    expect(res.status).toBe(201);
    expect(res.body.type).toBe('pdf');
    expect(cloudinary.uploadBuffer).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({ resource_type: 'raw' })
    );
  });

  test('SVG, or a fake ".png" that is really text → 400', async () => {
    const svg = await request(app)
      .post('/api/upload').set(exhibitor.auth).attach('file', SVG, 'logo.svg');
    const fake = await request(app)
      .post('/api/upload').set(exhibitor.auth)
      .attach('file', Buffer.from('hello'), { filename: 'logo.png', contentType: 'image/png' });

    expect(svg.status).toBe(400);
    expect(fake.status).toBe(400);
    expect(cloudinary.uploadBuffer).not.toHaveBeenCalled();
  });

  test('file over 2 MB → 400', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
    const res = await request(app)
      .post('/api/upload').set(exhibitor.auth).attach('file', big, 'big.png');

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/2 MB/);
  });

  test('no file → 400', async () => {
    const res = await request(app).post('/api/upload').set(exhibitor.auth);
    expect(res.status).toBe(400);
  });

  test('attendee → 403, no token → 401', async () => {
    const a = await request(app)
      .post('/api/upload').set(attendee.auth).attach('file', PNG, 'logo.png');
    const b = await request(app).post('/api/upload').attach('file', PNG, 'logo.png');

    expect(a.status).toBe(403);
    expect(b.status).toBe(401);
  });

  test('Cloudinary keys missing → clear 500 message', async () => {
    cloudinary.isCloudinaryReady.mockReturnValueOnce(false);
    const res = await request(app)
      .post('/api/upload').set(exhibitor.auth).attach('file', PNG, 'logo.png');

    expect(res.status).toBe(500);
    expect(res.body.message).toMatch(/not set up/);
  });
});
