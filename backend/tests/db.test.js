const mongoose = require('mongoose');

jest.mock('../src/services/planCache.service', () => ({ loadPlanCache: jest.fn() }));

const { waitForConnection } = require('../src/config/db');

describe('waitForConnection', () => {
   const { connection } = mongoose;
   const command = jest.fn();

   beforeEach(() => {
      command.mockReset();
      connection.db = { command };
   });

   afterAll(() => {
      connection.readyState = 0;
      connection.db = null;
   });

   it('asks nothing while the connection is open', async () => {
      connection.readyState = 1;

      await waitForConnection();

      expect(command).not.toHaveBeenCalled();
   });

   it('sends a ping when the connection was lost, and passes a failure on', async () => {
      connection.readyState = 0;

      command.mockResolvedValueOnce({ ok: 1 });
      await waitForConnection();
      expect(command).toHaveBeenCalledWith({ ping: 1 });

      command.mockRejectedValueOnce(new Error('no server'));
      await expect(waitForConnection()).rejects.toThrow('no server');
   });
});
