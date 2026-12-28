const request = require('supertest');
const testDb = require('./testDb');

let app;

beforeAll(async () => {
  await testDb.connect();

  app = require('../src/app');
});

afterAll(async () => {
  await testDb.closeDatabase();
});

describe('CORS for audio streaming', () => {
  it('allows range requests and exposes range headers for audio streaming', async () => {
    const res = await request(app)
      .options('/api/music/stream/test-song-id')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'range');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-headers']).toEqual(expect.stringContaining('range'));
    expect(res.headers['access-control-expose-headers']).toEqual(expect.stringContaining('Content-Range'));
  });
});
