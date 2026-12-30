const request = require('supertest');

// The request limits are only active in production.
describe('request limits that all instances share', () => {
   const original = { ...process.env };
   let app;
   let database;
   let RequestCount;
   let SharedRateLimitStore;

   beforeAll(async () => {
      Object.assign(process.env, {
         NODE_ENV: 'production',
         AUTH_RATE_LIMIT_MAX: '3'
      });
      jest.resetModules();
      app = require('../src/app');
      database = require('./testDb');
      RequestCount = require('../src/models/requestCount.model');
      SharedRateLimitStore = require('../src/utils/sharedRateLimitStore');
      await database.connect();
   });

   afterEach(() => database.clearDatabase());

   afterAll(async () => {
      process.env = original;
      await database.closeDatabase();
   });

   const createStore = (name = 'login', windowMs = 60 * 1000) => {
      const store = new SharedRateLimitStore(name);
      store.init({ windowMs });
      return store;
   };

   const login = (address) => request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', address)
      .send({ email: 'nobody@example.com', password: 'Wrong-password-1' })
      .then((res) => res.status);

   it('stops a visitor who tries too many passwords, and nobody else', async () => {
      const first = [await login('203.0.113.1'), await login('203.0.113.1'), await login('203.0.113.1')];

      expect(first).not.toContain(429);
      expect(await login('203.0.113.1')).toBe(429);
      expect(await login('203.0.113.2')).not.toBe(429);

      const counts = await RequestCount.find().sort('_id').lean();
      expect(counts).toMatchObject([
         { _id: 'auth:203.0.113.1', count: 4 },
         { _id: 'auth:203.0.113.2', count: 1 }
      ]);
   });

   it('counts on where another instance stopped', async () => {
      const [oneInstance, otherInstance] = [createStore(), createStore()];

      await oneInstance.increment('203.0.113.1');
      await oneInstance.increment('203.0.113.1');

      expect((await otherInstance.increment('203.0.113.1')).totalHits).toBe(3);
   });

   it('counts every one of many requests at the same moment', async () => {
      const store = createStore();

      const results = await Promise.all(Array.from({ length: 25 }, () => store.increment('203.0.113.1')));

      const hits = results.map((result) => result.totalHits).sort((a, b) => a - b);
      expect(hits).toEqual(Array.from({ length: 25 }, (_, index) => index + 1));
   });

   it('starts again at one when the time is over, and not before', async () => {
      const store = createStore('login', 400);

      const { resetTime } = await store.increment('203.0.113.1');
      const second = await store.increment('203.0.113.1');
      expect(second).toEqual({ totalHits: 2, resetTime });

      await new Promise((resolve) => setTimeout(resolve, 450));
      expect((await store.increment('203.0.113.1')).totalHits).toBe(1);
   });

   it('keeps the limits of different routes apart', async () => {
      await createStore('login').increment('203.0.113.1');

      expect((await createStore('payment').increment('203.0.113.1')).totalHits).toBe(1);
   });

   it('can take back a request and forget a visitor', async () => {
      const store = createStore();
      await store.increment('203.0.113.1');
      await store.increment('203.0.113.1');

      await store.decrement('203.0.113.1');
      expect((await RequestCount.findById('login:203.0.113.1')).count).toBe(1);

      await store.resetKey('203.0.113.1');
      expect(await RequestCount.countDocuments()).toBe(0);
   });
});
