const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const FlightEvent = require('../src/models/FlightEvent');
const Tracking = require('../src/models/Tracking');

let mongo;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await FlightEvent.syncIndexes();
});
after(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => { await Tracking.collection.deleteMany({}); await FlightEvent.collection.deleteMany({}); });

const post = (fn, body) => request(app).post(`/api/flights/${fn}/status`).send(body);

test('every status change is appended to the event log, latest first', async () => {
  await post('ai101', { status: 'SCHEDULED', currentLocation: 'IDR' }).expect(201);
  await post('AI101', { status: 'DEPARTED', currentLocation: 'IDR', altitude: 3000 }).expect(201);
  await post('AI101', { status: 'LANDED', currentLocation: 'DEL' }).expect(201);

  const res = await request(app).get('/api/flights/AI101/events').expect(200);
  assert.deepStrictEqual(res.body.map(e => e.toStatus), ['LANDED', 'DEPARTED', 'SCHEDULED']);
  assert.deepStrictEqual(res.body.map(e => e.fromStatus), ['DEPARTED', 'SCHEDULED', null]);
  assert.strictEqual(await Tracking.countDocuments(), 1, 'current status stays a single document');
});

test('history is isolated per flight and honours limit', async () => {
  await post('AI101', { status: 'SCHEDULED', currentLocation: 'IDR' });
  await post('6E202', { status: 'SCHEDULED', currentLocation: 'BOM' });
  await post('6E202', { status: 'BOARDING', currentLocation: 'BOM' });

  const res = await request(app).get('/api/flights/6E202/events?limit=1').expect(200);
  assert.strictEqual(res.body.length, 1);
  assert.strictEqual(res.body[0].toStatus, 'BOARDING');
});

test('rejects incomplete updates without writing to the log', async () => {
  await post('AI101', { status: 'DEPARTED' }).expect(400);
  assert.strictEqual(await FlightEvent.countDocuments(), 0);
});

test('event log is append-only', async () => {
  await post('AI101', { status: 'SCHEDULED', currentLocation: 'IDR' });
  await assert.rejects(FlightEvent.updateOne({}, { toStatus: 'X' }), /append-only/);
  await assert.rejects(FlightEvent.deleteMany({}), /append-only/);
  assert.strictEqual(await FlightEvent.countDocuments(), 1);
});

test('GraphQL flightHistory returns the same log', async () => {
  await post('AI101', { status: 'SCHEDULED', currentLocation: 'IDR' });
  await post('AI101', { status: 'DEPARTED', currentLocation: 'IDR' });
  const res = await request(app).post('/graphql')
    .send({ query: '{ flightHistory(flightNumber: "AI101") { fromStatus toStatus location } }' })
    .expect(200);
  assert.deepStrictEqual(res.body.data.flightHistory.map(e => e.toStatus), ['DEPARTED', 'SCHEDULED']);
});

test('event log has a (flightNumber, at) index', async () => {
  const idx = await FlightEvent.collection.indexes();
  assert.ok(idx.some(i => i.key.flightNumber === 1 && i.key.at === -1));
});
