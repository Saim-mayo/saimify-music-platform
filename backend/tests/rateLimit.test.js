const request = require('supertest');

// The request limit is only active in production.
describe('global request limit', () => {
   const original = { ...process.env };
   let app;

   beforeAll(() => {
      Object.assign(process.env, {
         NODE_ENV: 'production',
         GLOBAL_RATE_LIMIT_MAX: '3',
         TRUST_PROXY_HOPS: '2'
      });
      jest.resetModules();
      app = require('../src/app');
   });

   afterAll(() => {
      process.env = original;
   });

   const statuses = async (path, forwardedFor, count = 5) => {
      const result = [];
      for (let i = 0; i < count; i++) {
         const res = await request(app).get(path).set('X-Forwarded-For', forwardedFor);
         result.push(res.status);
      }
      return result;
   };

   it('stops a visitor who sends too many requests', async () => {
      expect(await statuses('/api/nothing-here', '1.1.1.1, 9.9.9.9')).toEqual([404, 404, 404, 429, 429]);
   });

   it('counts every visitor behind the same proxy separately', async () => {
      expect(await statuses('/api/nothing-here', '2.2.2.2, 9.9.9.9', 3)).not.toContain(429);
   });

   it('never blocks the health check', async () => {
      expect(await statuses('/health', '3.3.3.3, 9.9.9.9')).not.toContain(429);
      expect(await statuses('/api/health', '3.3.3.3, 9.9.9.9')).not.toContain(429);
   });

   it('leaves streaming to its own limit', async () => {
      const path = '/api/music/stream/507f1f77bcf86cd799439011';
      expect(await statuses(path, '4.4.4.4, 9.9.9.9')).toEqual([401, 401, 401, 401, 401]);
   });
});
