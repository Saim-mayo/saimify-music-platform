const request = require('supertest');

jest.mock('../src/config/db', () => jest.fn());

const connectDB = require('../src/config/db');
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
});
