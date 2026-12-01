// T14: public exhibitor directory (search + booth locations)
const request = require('supertest');
const { startDB, stopDB, clearDB, makeUser, makeExpo } = require('./helpers');
const app = require('../server');
const Booth = require('../models/Booth');

let admin, green, food, expo;

beforeAll(startDB);
afterAll(stopDB);

beforeEach(async () => {
  await clearDB();
  admin = await makeUser('admin');
  green = await makeUser('exhibitor', { companyName: 'GreenTech', companyCategory: 'Energy', products: ['Solar lamp'] });
  food = await makeUser('exhibitor', { companyName: 'FreshBite', companyCategory: 'Food' });
  await makeUser('exhibitor', { companyName: 'Hidden Co', isApproved: false });
  expo = await makeExpo(admin.user);
  await Booth.create({ expo: expo._id, boothNumber: 'A1', floorSection: 'Hall A', status: 'booked', exhibitor: green.user._id });
  await Booth.create({ expo: expo._id, boothNumber: 'A2', status: 'pending', exhibitor: food.user._id });
});

const search = (keyword) => request(app).get('/api/exhibitors/search').query(keyword ? { keyword } : {});

test('lists only approved exhibitors, sorted by company', async () => {
  const res = await search();
  expect(res.status).toBe(200);
  expect(res.body.map((e) => e.companyName)).toEqual(['FreshBite', 'GreenTech']);
});

test('each exhibitor has only its BOOKED booths with expo title', async () => {
  const res = await search();
  const g = res.body.find((e) => e.companyName === 'GreenTech');
  const f = res.body.find((e) => e.companyName === 'FreshBite');
  expect(g.booths).toHaveLength(1);
  expect(g.booths[0]).toMatchObject({ boothNumber: 'A1', floorSection: 'Hall A' });
  expect(g.booths[0].expo.title).toBe('Tech Expo');
  expect(g.booths[0].exhibitor).toBeUndefined();
  expect(f.booths).toEqual([]); // pending booth is not shown
});

test('keyword also matches products', async () => {
  const res = await search('solar');
  expect(res.body.map((e) => e.companyName)).toEqual(['GreenTech']);
});

test('no private fields in the list', async () => {
  const res = await search();
  res.body.forEach((e) => {
    expect(e.password).toBeUndefined();
    expect(e.resetTokenHash).toBeUndefined();
    expect(e.digitalPassId).toBeUndefined();
    expect(e.isApproved).toBeUndefined();
  });
});

test('regex characters in keyword do not break search', async () => {
  const res = await search('(((');
  expect(res.status).toBe(200);
  expect(res.body).toEqual([]);
});
