const request = require('supertest');
const testDb = require('./testDb');

let app;

beforeAll(async () => {
   process.env.VERCEL_GIT_COMMIT_SHA = 'abc123';
   await testDb.connect();

   app = require('../src/app');
});

afterAll(async () => {
   delete process.env.VERCEL_GIT_COMMIT_SHA;
   await testDb.closeDatabase();
});

describe('GET /health', () => {
   it('returns 200 with an ok status', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.db).toBe('connected');
      expect(res.body.timestamp).toBeDefined();
      expect(typeof res.body.uptime).toBe('number');
   });

   it('names the commit that runs, so everybody can see whether a change is live', async () => {
      const res = await request(app).get('/api/health');

      expect(res.body.commit).toBe('abc123');
   });
});