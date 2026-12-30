const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../src/services/planCache.service', () => ({ loadPlanCache: jest.fn() }));
// The real one is frozen, and the address of the database comes later here.
jest.mock('../src/config/env', () => ({ ...jest.requireActual('../src/config/env') }));

const env = require('../src/config/env');
const logger = require('../src/config/logger');
const connectDB = require('../src/config/db');
const User = require('../src/models/user.model');

let server;

beforeAll(async () => {
   server = await MongoMemoryServer.create();
   env.MONGO_URI = server.getUri('indexes');
}, 180000);

afterEach(() => {
   jest.restoreAllMocks();
});

afterAll(async () => {
   await mongoose.disconnect();
   await server?.stop();
});

// Like a new server instance: a new connection and nothing remembered.
const start = async () => {
   await mongoose.disconnect();
   await connectDB();
   // Mongoose sends its own index commands in the background.
   await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
};

// Counted by the database, so it does not matter who sent them.
const countIndexCommands = async () => {
   const { metrics } = await mongoose.connection.db.admin().command({ serverStatus: 1 });
   return Number(metrics.commands.createIndexes.total) + Number(metrics.commands.create.total);
};

const uniqueIndexOn = (field) => expect.arrayContaining([
   expect.objectContaining({ key: { [field]: 1 }, unique: true })
]);

describe('database indexes', () => {
   it('are built at the first start, and the next start sends no command for them', async () => {
      await start();
      expect(await User.collection.indexes()).toEqual(uniqueIndexOn('email'));

      const before = await countIndexCommands();
      expect(before).toBeGreaterThan(0);
      await start();
      expect(await countIndexCommands()).toBe(before);
   });

   it('are built again when a model got a new one', async () => {
      const Ticket = mongoose.model('Ticket', new mongoose.Schema({ number: { type: Number, unique: true } }));

      await start();

      expect(await Ticket.collection.indexes()).toEqual(uniqueIndexOn('number'));
   });

   it('are tried again at the next start when one cannot be built', async () => {
      const Seat = mongoose.model('Seat', new mongoose.Schema({ place: { type: String, unique: true } }));
      await mongoose.connection.collection('seats').insertMany([{ place: 'A1' }, { place: 'A1' }]);
      const error = jest.spyOn(logger, 'error').mockImplementation(() => {});

      // The site starts all the same, and the log says which model it is.
      await start();
      expect(error).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledWith(
         { err: expect.objectContaining({ code: 11000 }), model: 'Seat' },
         expect.any(String)
      );

      await Seat.collection.deleteOne({ place: 'A1' });
      await start();
      expect(error).toHaveBeenCalledTimes(1);
      expect(await Seat.collection.indexes()).toEqual(uniqueIndexOn('place'));
   });
});
