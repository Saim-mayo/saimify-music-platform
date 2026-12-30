const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');

jest.mock('../src/config/limits', () => ({
   ...jest.requireActual('../src/config/limits'),
   demoMaxAccounts: 3
}));

// Nothing in the demo may reach these three.
jest.mock('../src/services/stripe.service', () => ({
   createCheckoutSession: jest.fn(),
   changeSubscriptionPlan: jest.fn(),
   cancelStripeSubscription: jest.fn(),
   resumeStripeSubscription: jest.fn(),
   createBillingPortal: jest.fn(),
   getSubscription: jest.fn(),
   getCustomerSubscriptions: jest.fn()
}));
jest.mock('../src/services/storage.service', () => ({ uploadFile: jest.fn() }));
jest.mock('../src/services/email.service', () => ({
   sendPasswordResetEmail: jest.fn().mockResolvedValue(),
   sendVerificationEmail: jest.fn().mockResolvedValue()
}));

const outside = [
   jest.requireMock('../src/services/stripe.service'),
   jest.requireMock('../src/services/storage.service'),
   jest.requireMock('../src/services/email.service')
].flatMap((service) => Object.values(service));

const User = require('../src/models/user.model');
const Plan = require('../src/models/plan.model');
const Music = require('../src/models/music.model');
const Playlist = require('../src/models/playlist.model');
const Queue = require('../src/models/queue.model');
const Like = require('../src/models/like.model');
const History = require('../src/models/history.model');
const Notification = require('../src/models/notification.model');
const RefreshToken = require('../src/models/refreshToken.model');
const { loadPlanCache } = require('../src/services/planCache.service');

const HOUR_MS = 60 * 60 * 1000;

let app;

const seedPlan = (planKey, level) => Plan.create({
   planKey,
   name: planKey,
   level,
   stripeProductId: `prod_${planKey}`,
   prices: [{ stripePriceId: `price_${planKey}`, interval: 'monthly', amount: level * 500, currency: 'usd', active: true }],
   features: { dailyPlayLimit: null, canDownload: true, maxDownloads: 10, adFree: true },
   isActive: true
});

const seedSongs = async (count) => {
   const { user: artist } = await createAuthedUser({ role: 'artist' });

   return Music.insertMany(Array.from({ length: count }, (_, index) => ({
      fileId: `file_${index}`,
      filePath: `/test/${index}.mp3`,
      title: `Song ${index}`,
      artist: artist._id,
      status: 'active',
      premiumOnly: index === 0
   })));
};

const startDemo = async () => {
   const res = await request(app).post('/api/auth/demo');
   expect(res.status).toBe(201);

   return {
      id: res.body.user.id,
      username: res.body.user.username,
      cookie: res.headers['set-cookie'].map((cookie) => cookie.split(';')[0])
   };
};

const call = (method, path, visitor) => request(app)[method](`/api${path}`).set('Cookie', visitor.cookie);

const makeOlder = (id, hours) => User.collection.updateOne(
   { _id: new User({ _id: id })._id },
   { $set: { createdAt: new Date(Date.now() - hours * HOUR_MS) } }
);

const countData = async (id) => ({
   users: await User.countDocuments({ _id: id }),
   playlists: await Playlist.countDocuments({ user: id }),
   queues: await Queue.countDocuments({ user: id }),
   likes: await Like.countDocuments({ user: id }),
   plays: await History.countDocuments({ user: id }),
   notifications: await Notification.countDocuments({ recipientId: id }),
   sessions: await RefreshToken.countDocuments({ userId: id })
});

beforeAll(async () => {
   await connect();
   app = require('../src/app');
});

beforeEach(async () => {
   await seedPlan('basic', 1);
   await seedPlan('max', 3);
   await seedPlan('pro', 2);
   await loadPlanCache();
});

afterEach(async () => {
   outside.forEach((mock) => mock.mockClear());
   await clearDatabase();
});

afterAll(async () => {
   await closeDatabase();
});

describe('POST /api/auth/demo', () => {
   it('logs the visitor in to an account that already has some music', async () => {
      const [premiumSong] = await seedSongs(12);
      const visitor = await startDemo();

      const me = await call('get', '/users/me', visitor);
      expect(me.status).toBe(200);
      expect(me.body.user).toMatchObject({ isDemo: true, role: 'user' });
      expect(me.body.user.subscription).toMatchObject({ plan: 'max', status: 'active' });

      const endsInMs = new Date(me.body.user.subscription.expiresAt) - Date.now();
      expect(endsInMs).toBeGreaterThan(23 * HOUR_MS);
      expect(endsInMs).toBeLessThanOrEqual(24 * HOUR_MS);

      const playlists = await Playlist.find({ user: visitor.id });
      expect(playlists.map((playlist) => playlist.songs.length)).toEqual([5, 5]);
      expect(await countData(visitor.id)).toMatchObject({ likes: 4, plays: 6 });

      // The plan really counts: a premium song is free to play.
      const premium = await call('get', `/music/can-stream/${premiumSong._id}`, visitor);
      expect(premium.status).toBe(200);
   });

   it('does not offer private or deleted songs', async () => {
      const [hidden, deleted, visible] = await seedSongs(3);
      await Music.updateOne({ _id: hidden._id }, { visibility: 'private' });
      await Music.updateOne({ _id: deleted._id }, { isDeleted: true });

      const visitor = await startDemo();

      const likes = await Like.find({ user: visitor.id });
      expect(likes.map((like) => String(like.song))).toEqual([String(visible._id)]);
   });

   it('also works while the site has no songs and no paid plans', async () => {
      await Plan.deleteMany({});
      await loadPlanCache();

      const visitor = await startDemo();

      expect((await call('get', '/users/me', visitor)).status).toBe(200);
      expect(await countData(visitor.id)).toMatchObject({ playlists: 0, likes: 0, plays: 0 });
   });

   it('gives two visitors two accounts that do not touch each other', async () => {
      const [song] = await seedSongs(4);
      const first = await startDemo();
      const second = await startDemo();
      expect(first.id).not.toBe(second.id);

      const mine = await Playlist.findOne({ user: first.id });
      expect((await call('delete', `/playlists/${mine._id}`, first)).status).toBe(200);
      expect((await call('post', '/queue/add', first).send({ songId: song._id })).status).toBe(200);

      expect(await countData(first.id)).toMatchObject({ playlists: 1, queues: 1 });
      expect(await countData(second.id)).toMatchObject({ playlists: 2, queues: 0 });

      const theirs = await Playlist.findOne({ user: second.id });
      expect((await call('delete', `/playlists/${theirs._id}`, first)).status).toBe(403);
   });
});

describe('what a demo account may not do', () => {
   it.each([
      ['post', '/users/me/avatar', {}],
      ['patch', '/users/set-password', { password: 'Password123!' }],
      ['post', '/users/artist/request', {}],
      ['post', '/payment/checkout', { planKey: 'pro', interval: 'monthly' }],
      ['post', '/payment/change-plan', { planKey: 'pro', interval: 'monthly' }],
      ['post', '/payment/billing-portal', {}],
      ['delete', '/payment/subscription', {}],
      ['post', '/payment/subscription/resume', {}]
   ])('%s %s', async (method, path, body) => {
      const visitor = await startDemo();
      const before = await User.findById(visitor.id).select('+password').lean();

      const res = await call(method, path, visitor).send(body);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('DEMO_NOT_ALLOWED');
      expect(res.body.message).toMatch(/create a free account/i);
      expect(await User.findById(visitor.id).select('+password').lean()).toEqual(before);
      expect(await Notification.countDocuments({})).toBe(0);
      outside.forEach((mock) => expect(mock).not.toHaveBeenCalled());
   });

   it('uploads no playlist cover, but can make and rename playlists', async () => {
      const visitor = await startDemo();
      const cover = { filename: 'cover.png', contentType: 'image/png' };

      const withCover = await call('post', '/playlists', visitor)
         .field('title', 'With a cover')
         .attach('cover', Buffer.from('png'), cover);
      expect(withCover.status).toBe(403);

      const created = await call('post', '/playlists', visitor).send({ title: 'My mix' });
      expect(created.status).toBe(201);

      const path = `/playlists/${created.body.playlist._id}`;
      expect((await call('put', path, visitor).attach('cover', Buffer.from('png'), cover)).status).toBe(403);

      const renamed = await call('put', path, visitor).field('title', 'My best mix');
      expect(renamed.status).toBe(200);
      expect(renamed.body.playlist.title).toBe('My best mix');
      outside.forEach((mock) => expect(mock).not.toHaveBeenCalled());
   });

   it('gets no emails and cannot be used to log in', async () => {
      const visitor = await startDemo();
      const email = `${visitor.username}@demo.invalid`;

      await request(app).post('/api/auth/forgot-password').send({ email }).expect(200);
      await request(app).post('/api/auth/resend-verification').send({ email }).expect(200);
      outside.forEach((mock) => expect(mock).not.toHaveBeenCalled());

      const login = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
      expect(login.status).toBe(401);
      expect(login.body.message).toBe('Invalid credentials');
   });
});

describe('cleaning up', () => {
   it('removes demo accounts after a day with all their data, and nothing else', async () => {
      const [song] = await seedSongs(4);
      const old = await startDemo();
      const young = await startDemo();
      await call('post', '/queue/add', old).send({ songId: song._id });
      await Notification.create({ recipientId: old.id, type: 'admin_alert', title: 'Hello', message: 'Hello' });
      await makeOlder(old.id, 25);
      await makeOlder(young.id, 23);

      const { user, cookie } = await createAuthedUser();
      const real = { id: user._id, cookie: [cookie] };
      await call('post', '/playlists', real).send({ title: 'Keep me' });
      await call('post', '/likes/like', real).send({ songId: song._id });
      await makeOlder(real.id, 1000);
      const realBefore = await countData(real.id);
      const youngBefore = await countData(young.id);

      await startDemo();

      expect(Object.values(await countData(old.id))).toEqual([0, 0, 0, 0, 0, 0, 0]);
      expect(await countData(young.id)).toEqual(youngBefore);
      expect(await countData(real.id)).toEqual(realBefore);
      expect(realBefore).toMatchObject({ users: 1, playlists: 1, likes: 1 });
      expect(await Music.countDocuments({})).toBe(4);

      // The browser of the old visitor still has its cookies.
      expect((await call('get', '/users/me', old)).status).toBe(401);
      expect((await call('post', '/auth/refresh-token', old)).status).toBe(401);
   });

   it('replaces the oldest demo account when there are too many', async () => {
      const visitors = [];
      for (let index = 0; index < 4; index += 1) visitors.push(await startDemo());

      const left = await User.find({ isDemo: true }).distinct('_id');
      expect(left.map(String).sort()).toEqual(visitors.slice(1).map((visitor) => visitor.id).sort());
   });
});
