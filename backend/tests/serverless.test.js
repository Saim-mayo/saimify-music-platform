const request = require('supertest');

jest.mock('../src/config/db', () => Object.assign(jest.fn(), { waitForConnection: jest.fn() }));
jest.mock('../src/services/planCache.service', () => ({
   ...jest.requireActual('../src/services/planCache.service'),
   getCacheMeta: jest.fn(() => ({ loadedAt: null })),
   loadPlanCache: jest.fn()
}));

const connectDB = require('../src/config/db');
const { getCacheMeta, loadPlanCache } = require('../src/services/planCache.service');
const handler = require('../src/serverless');

describe('serverless entry point', () => {
   it('answers 503 while the database is down and tries again on the next request', async () => {
      connectDB.mockRejectedValueOnce(new Error('database is down'));

      const failed = await request(handler).get('/api/nothing-here');
      expect(failed.status).toBe(503);
      expect(failed.body.message).toMatch(/database cannot be reached/);

      connectDB.mockResolvedValue();
      const answered = await request(handler).get('/api/nothing-here');
      expect(answered.status).toBe(404);
      expect(connectDB).toHaveBeenCalledTimes(2);
   });

   it('keeps the open connection for the following requests', async () => {
      connectDB.mockClear();

      const answers = await Promise.all([1, 2, 3].map(() => request(handler).get('/api/nothing-here')));

      expect(answers.map((res) => res.status)).toEqual([404, 404, 404]);
      expect(connectDB).not.toHaveBeenCalled();
   });

   it('waits for a connection that was lost while the instance slept', async () => {
      let reconnect;
      connectDB.waitForConnection.mockReturnValueOnce(new Promise((resolve) => { reconnect = resolve; }));
      let answered = false;
      const answer = request(handler).get('/api/nothing-here').then((res) => {
         answered = true;
         return res;
      });

      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(answered).toBe(false);

      reconnect();
      expect((await answer).status).toBe(404);
   });

   it('reads the plans again after five minutes, not before', async () => {
      const minutesAgo = (minutes) => ({ loadedAt: new Date(Date.now() - minutes * 60 * 1000) });

      getCacheMeta.mockReturnValue(minutesAgo(4));
      await request(handler).get('/api/nothing-here');
      expect(loadPlanCache).not.toHaveBeenCalled();

      getCacheMeta.mockReturnValue(minutesAgo(6));
      await request(handler).get('/api/nothing-here');
      expect(loadPlanCache).toHaveBeenCalledTimes(1);
   });
});
