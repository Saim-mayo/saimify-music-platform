const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');
const User = require('../src/models/user.model');
const Music = require('../src/models/music.model');
const Plan = require('../src/models/plan.model');
const { loadPlanCache } = require('../src/services/planCache.service');

const FREE_LIMIT = 10;

let app;
let songs;

const seedPlan = (planKey, level, dailyPlayLimit) => Plan.create({
   planKey,
   name: planKey,
   level,
   stripeProductId: `prod_${planKey}`,
   prices: [{ stripePriceId: `price_${planKey}`, interval: 'monthly', amount: level * 500, currency: 'usd', active: true }],
   features: { dailyPlayLimit, canDownload: false, maxDownloads: 0, adFree: false },
   isActive: true
});

const createListener = (plan) => createAuthedUser(
   plan ? { subscription: { plan, billingInterval: 'monthly', status: 'active' } } : {}
);

const stream = (listener, song, headers = {}) => request(app)
   .get(`/api/music/stream/${song._id}`)
   .set({ Cookie: listener.cookie, ...headers });

const playAll = async (listener, list) => {
   const statuses = [];
   for (const song of list) statuses.push((await stream(listener, song)).status);
   return statuses;
};

beforeAll(async () => {
   await connect();
   app = require('../src/app');
});

beforeEach(async () => {
   const { user: artist } = await createAuthedUser({ role: 'artist' });
   songs = await Music.insertMany(Array.from({ length: FREE_LIMIT + 2 }, (_, index) => ({
      fileId: `file_${index}`,
      filePath: `/songs/${index}.mp3`,
      title: `Song ${index}`,
      artist: artist._id,
      status: 'active'
   })));
});

afterEach(async () => {
   await clearDatabase();
});

afterAll(async () => {
   await closeDatabase();
});

describe('songs per day', () => {
   it('stops the free plan after its number of songs, but not a song of today', async () => {
      const listener = await createListener();
      expect(await playAll(listener, songs.slice(0, FREE_LIMIT))).toEqual(Array(FREE_LIMIT).fill(302));

      const oneMore = await stream(listener, songs[FREE_LIMIT]);
      expect(oneMore.status).toBe(403);
      expect(oneMore.body.message).toMatch(/daily limit reached.*10 songs a day/i);

      expect((await stream(listener, songs[0])).status).toBe(302);
   });

   it('counts a song once, however often the browser asks for it', async () => {
      const listener = await createListener();

      // This is what Safari does: a first look, the start, then the rest.
      await stream(listener, songs[0], { Range: 'bytes=0-1' });
      await stream(listener, songs[0], { Range: 'bytes=0-' });
      await stream(listener, songs[0], { Range: 'bytes=500000-' });

      const { dailyUsage } = await User.findById(listener.user._id);
      expect(dailyUsage.plays).toBe(1);
      expect(dailyUsage.songs.map(String)).toEqual([String(songs[0]._id)]);
   });

   it('cannot be tricked with a range that does not start at zero', async () => {
      const listener = await createListener();
      await playAll(listener, songs.slice(0, FREE_LIMIT));

      const res = await stream(listener, songs[FREE_LIMIT], { Range: 'bytes=1-' });

      expect(res.status).toBe(403);
      expect(res.headers.location).toBeUndefined();
   });

   it('lets no extra song through when many are started at the same moment', async () => {
      const listener = await createListener();
      await playAll(listener, songs.slice(0, FREE_LIMIT - 1));

      const statuses = await Promise.all(
         songs.slice(FREE_LIMIT - 1).map((song) => stream(listener, song).then((res) => res.status))
      );

      expect(statuses.sort()).toEqual([302, 403, 403]);
   });

   it('starts again the next day', async () => {
      const listener = await createListener();
      await User.updateOne({ _id: listener.user._id }, {
         dailyUsage: { date: '2020-01-01', plays: FREE_LIMIT, songs: songs.slice(0, FREE_LIMIT).map((song) => song._id) }
      });

      expect((await stream(listener, songs[FREE_LIMIT])).status).toBe(302);

      const { dailyUsage } = await User.findById(listener.user._id);
      expect(dailyUsage.plays).toBe(1);
      expect(dailyUsage.date).not.toBe('2020-01-01');
   });

   it('uses the limit of a paid plan too, and none for an unlimited plan', async () => {
      await seedPlan('basic', 1, 3);
      await seedPlan('pro', 2, null);
      await loadPlanCache();

      expect(await playAll(await createListener('basic'), songs.slice(0, 4))).toEqual([302, 302, 302, 403]);

      const pro = await createListener('pro');
      expect(await playAll(pro, songs)).toEqual(Array(songs.length).fill(302));
      expect((await User.findById(pro.user._id)).dailyUsage.plays).toBe(0);
   });

   it('says before the song starts whether it may be played, without counting it', async () => {
      const listener = await createListener();
      const ask = (song) => request(app).get(`/api/music/can-stream/${song._id}`).set('Cookie', listener.cookie);

      expect((await ask(songs[0])).status).toBe(200);
      expect((await User.findById(listener.user._id)).dailyUsage.plays).toBe(0);

      await playAll(listener, songs.slice(0, FREE_LIMIT));
      expect((await ask(songs[0])).status).toBe(200);
      expect((await ask(songs[FREE_LIMIT])).status).toBe(403);
   });
});
