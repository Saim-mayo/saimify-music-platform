const mongoose = require('mongoose');
const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');

// No button of the demo may reach these two.
jest.mock('../src/services/stripe.service', () => ({
   cancelStripeSubscription: jest.fn()
}));
jest.mock('../src/services/email.service', () => ({
   sendPasswordResetEmail: jest.fn(),
   sendVerificationEmail: jest.fn()
}));

const outside = [
   jest.requireMock('../src/services/stripe.service'),
   jest.requireMock('../src/services/email.service')
].flatMap((service) => Object.values(service));

const User = require('../src/models/user.model');
const Music = require('../src/models/music.model');
const Album = require('../src/models/album.model');
const Playlist = require('../src/models/playlist.model');
const Payment = require('../src/models/payment.model');
const AdminActionLog = require('../src/models/adminActionLog.model');
const adminRoutes = require('../src/routes/admin.routes');
const demoAdminRoutes = require('../src/routes/demoAdmin.routes');

const DAY_MS = 24 * 60 * 60 * 1000;
const CHANGED_NOTHING = { success: true, isDemo: true, message: 'Demo: nothing was changed.' };

let app;
let demo;
let admin;
let real;

const listRoutes = (router) => router.stack
   .filter((layer) => layer.route)
   .flatMap(({ route }) => Object.keys(route.methods).map((method) => ({ method, path: route.path })));

const call = (method, path, { cookie }) => request(app)[method](`/api/admin${path}`).set('Cookie', [cookie]);

// The same addresses that the admin pages use, with the IDs of real documents.
const callRoute = ({ method, path }, account) => {
   const address = path.replace(':userId', real.listener._id).replace(':playlistId', real.playlist._id);
   return call(method, address, account).send(method === 'get' ? undefined : { title: 'Hello', message: 'To everybody' });
};

const dumpDatabase = async () => {
   const collections = Object.values(mongoose.connection.collections);
   const documents = await Promise.all(collections.map(({ collectionName }) => (
      mongoose.connection.db.collection(collectionName).find({}).sort({ _id: 1 }).toArray()
   )));
   return JSON.stringify(collections.map(({ collectionName }, index) => [collectionName, documents[index]]));
};

const createSong = (title, overrides = {}) => Music.create({
   title,
   artist: real.artist._id,
   fileId: 'file_1',
   filePath: '/songs/secret-file.mp3',
   status: 'active',
   ...overrides
});

const createAlbum = (title, musics, overrides = {}) => Album.create({
   title, musics: musics.map(({ _id }) => _id), artist: real.artist._id, ...overrides
});

// Which fields an answer has, also inside of objects. "__v" comes from Mongoose.
const shapeOf = (value) => {
   if (Array.isArray(value)) return value.slice(0, 1).map(shapeOf);
   if (value === null || typeof value !== 'object') return 'value';
   const names = Object.keys(value).filter((name) => name !== '__v').sort();
   return Object.fromEntries(names.map((name) => [name, shapeOf(value[name])]));
};

beforeAll(async () => {
   await connect();
   app = require('../src/app');
});

beforeEach(async () => {
   jest.clearAllMocks();

   demo = await createAuthedUser({
      username: 'demo_0a1b2c3d',
      email: 'demo_0a1b2c3d@demo.invalid',
      isDemo: true,
      role: 'artist',
      artistVerification: { status: 'approved', isVerified: true }
   });
   admin = await createAuthedUser({ username: 'realboss', email: 'boss@private.test', role: 'admin' });

   const { user: listener } = await createAuthedUser({
      username: 'realfriend',
      email: 'friend@private.test',
      artistVerification: { status: 'pending' },
      subscription: { plan: 'pro', billingInterval: 'monthly', status: 'active', stripeSubscriptionId: 'sub_real' }
   });
   // Every visitor of the site sees this name next to the songs.
   const { user: artist } = await createAuthedUser({
      username: 'charts', email: 'charts@private.test', role: 'artist', avatar: 'https://ik.example.com/charts.png'
   });
   real = { listener, artist };
   real.playlist = await Playlist.create({ title: 'Mixtape for Realfriend', user: listener._id });
   await AdminActionLog.create({
      adminId: admin.user._id,
      adminUsername: 'realboss',
      action: 'ban_user',
      targetUserId: listener._id,
      targetUsername: 'realfriend',
      metadata: { reason: 'A private reason' }
   });
});

afterEach(async () => {
   await clearDatabase();
});

afterAll(async () => {
   await closeDatabase();
});

describe('a demo account in the admin area', () => {
   it('gets an answer on every address, and nothing real is changed or told', async () => {
      const song = await createSong('Public song');
      await createAlbum('Public album', [song]);
      const routes = listRoutes(adminRoutes);
      expect(routes.length).toBeGreaterThanOrEqual(17);
      const before = await dumpDatabase();
      expect(before).toMatch(/realfriend.*A private reason/s);

      for (const route of routes) {
         const res = await callRoute(route, demo);
         const isKnown = listRoutes(demoAdminRoutes).some(({ method, path }) => method === route.method && path === route.path);

         expect({ ...route, status: res.status }).toEqual({ ...route, status: isKnown ? 200 : 403 });
         expect(res.body).toMatchObject(isKnown ? { success: true, isDemo: true } : { success: false, code: 'DEMO_NOT_ALLOWED' });
         // "realfriend", "realboss", the playlist, "private.test", "A private reason"
         expect(res.text).not.toMatch(/real|private/i);
      }

      expect(await dumpDatabase()).toBe(before);
      outside.forEach((mock) => expect(mock).not.toHaveBeenCalled());
   });

   it('knows no address that the real admin area does not have', () => {
      const realRoutes = listRoutes(adminRoutes);

      expect(listRoutes(demoAdminRoutes)).toHaveLength(14);
      listRoutes(demoAdminRoutes).forEach((route) => expect(realRoutes).toContainEqual(route));
   });

   it.each([
      ['get', '/users/68aa0000000000000000aaaa'],
      ['delete', '/users/68aa0000000000000000aaaa'],
      ['post', '/users'],
      ['put', '/playlists/68aa0000000000000000aaaa'],
      ['get', '/'],
      ['get', '/anything/else']
   ])('may not use %s %s', async (method, path) => {
      const res = await call(method, path, demo);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('DEMO_NOT_ALLOWED');
   });

   it('never reaches a route that somebody adds later', async () => {
      const handler = jest.fn((req, res) => res.json({ everything: true }));
      adminRoutes.get('/added-later', handler);

      try {
         expect((await call('get', '/added-later', demo)).status).toBe(403);
         expect(handler).not.toHaveBeenCalled();
         expect((await call('get', '/added-later', admin)).body).toEqual({ everything: true });
      } finally {
         adminRoutes.stack.pop();
      }
   });

   it.each([
      ['patch', '/users/:userId/ban'],
      ['patch', '/users/:userId/unban'],
      ['patch', '/users/:userId/subscription/cancel'],
      ['patch', '/artists/:userId/approve'],
      ['patch', '/artists/:userId/reject'],
      ['delete', '/playlists/:playlistId'],
      ['post', '/announcements']
   ])('%s %s says that nothing was changed', async (method, path) => {
      const res = await callRoute({ method, path }, demo);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(CHANGED_NOTHING);
   });
});

describe('the invented people', () => {
   const getUsers = async (query = '') => (await call('get', `/users${query}`, demo).expect(200)).body;

   it('are 12, look like real accounts and have addresses of nobody', async () => {
      const { users, pagination } = await getUsers();
      const realUsers = (await call('get', '/users?search=realfriend', admin)).body.users;

      expect(pagination).toEqual({ totalItems: 12, currentPage: 1, totalPages: 1 });
      users.forEach((user) => {
         expect(shapeOf(user)).toEqual(shapeOf(realUsers[0]));
         expect(user.email).toBe(`${user.username.toLowerCase().replaceAll(' ', '.')}@example.com`);
      });

      const joined = users.map(({ createdAt }) => Math.round((Date.now() - new Date(createdAt)) / DAY_MS));
      expect(joined).toEqual([...new Set(joined)].sort((first, second) => first - second));
      expect(joined[0]).toBe(1);

      expect(new Set(users.map(({ _id }) => _id)).size).toBe(12);
      expect(new Set(users.map(({ role }) => role))).toEqual(new Set(['user', 'artist', 'admin']));
      expect(new Set(users.map(({ subscription }) => subscription.plan))).toEqual(new Set(['free', 'basic', 'pro', 'max']));
      expect(users.filter(({ isBanned }) => isBanned)).toHaveLength(1);
   });

   it('have names that no real person can get', async () => {
      const { users } = await getUsers();
      const { cookie } = await createAuthedUser();

      for (const { username } of users) {
         const signUp = await request(app).post('/api/auth/register')
            .send({ username, email: 'new@private.test', password: 'Password123!' });
         const rename = await request(app).patch('/api/users/me').set('Cookie', [cookie]).send({ username });

         expect({ username, signUp: signUp.status, rename: rename.status }).toEqual({ username, signUp: 400, rename: 400 });
         // The names from Google can hold other letters, but passport.js takes out every space.
         expect(username).toContain(' ');
      }
   });

   it('can be searched and filtered', async () => {
      const names = async (query) => (await getUsers(query)).users.map(({ username }) => username);

      expect(await names('?search=%20AYESHA%20')).toEqual(['Ayesha Khan']);
      expect(await names('?search=ayesha%20kh')).toEqual(['Ayesha Khan']);
      expect(await names('?search=carlos.vega@example')).toEqual(['Carlos Vega']);
      expect(await names('?search=realfriend')).toEqual([]);
      expect(await names('?search=.*')).toEqual([]);
      expect(await names('?role=admin')).toEqual(['Sana Admin']);
      expect(await names('?isBanned=true')).toEqual(['Music Deals 99']);
      expect(await names('?isBanned=false')).toHaveLength(11);
      expect(await names('?role=artist&isBanned=false&search=khan')).toEqual(['Ayesha Khan']);
      // The page sends all fields, also the empty ones.
      expect(await names('?page=1&limit=20&search=&role=&isBanned=')).toHaveLength(12);
   });

   it('come in pages', async () => {
      const all = (await getUsers()).users.map(({ _id }) => _id);
      const pages = [await getUsers('?limit=5'), await getUsers('?limit=5&page=2'), await getUsers('?limit=5&page=3')];

      expect(pages.map(({ users }) => users.length)).toEqual([5, 5, 2]);
      expect(pages.flatMap(({ users }) => users.map(({ _id }) => _id))).toEqual(all);
      expect(pages[2].pagination).toEqual({ totalItems: 12, currentPage: 3, totalPages: 3 });
      expect((await getUsers('?limit=5&page=9')).users).toEqual([]);
      expect((await getUsers('?limit=-1&page=abc')).pagination.currentPage).toBe(1);
   });

   it('include two who want to be artists', async () => {
      const { body } = await call('get', '/artists/pending', demo);

      expect(body).toMatchObject({ isDemo: true, pagination: { totalItems: 2 } });
      expect(body.artists).toHaveLength(2);
      body.artists.forEach((artist) => (
         expect(artist).toMatchObject({ role: 'user', artistVerification: { status: 'pending' } })
      ));
      expect((await call('get', '/artists/pending?limit=1&page=2', demo)).body.artists).toHaveLength(1);
   });

   it('pay for the plan they have, after joining', async () => {
      await Payment.create({
         userId: real.listener._id, plan: 'pro', billingInterval: 'monthly', amount: 777, currency: 'usd', status: 'paid'
      });
      const { users } = await getUsers();
      const { payments, pagination } = (await call('get', '/payments', demo)).body;
      const forAdmin = (await call('get', '/payments', admin)).body;

      expect(pagination).toEqual({ totalItems: 9, currentPage: 1, totalPages: 1 });
      expect(new Set(payments.map(({ _id }) => _id)).size).toBe(9);
      payments.forEach((payment, index) => {
         const payer = users.find(({ _id }) => _id === payment.user._id);

         expect(shapeOf(payment)).toEqual(shapeOf(forAdmin.payments[0]));
         expect(payment).toMatchObject({
            user: { username: payer.username, email: payer.email },
            plan: payer.subscription.plan,
            billingInterval: payer.subscription.billingInterval
         });
         expect(payment.amount).toBeGreaterThan(0);
         expect(Payment.schema.path('status').enumValues).toContain(payment.status);
         expect(payment.createdAt > payer.createdAt).toBe(true);
         if (index) expect(payment.createdAt < payments[index - 1].createdAt).toBe(true);
      });

      // Who has to pay again ("past due") has a payment that did not go through.
      const late = users.find(({ subscription }) => subscription.status === 'past_due');
      expect(payments.find(({ user }) => user._id === late._id).status).toBe('failed');
      expect((await call('get', '/payments?limit=4&page=3', demo)).body.payments).toEqual([payments[8]].map(({ createdAt, ...rest }) => expect.objectContaining(rest)));
   });

   it('fit to the log: every action was done to one of them, after joining', async () => {
      const { users } = await getUsers();
      const { logs, pagination } = (await call('get', '/audit-log', demo)).body;
      const realLogs = (await call('get', '/audit-log', admin)).body.logs;

      expect(pagination.totalItems).toBe(9);
      logs.forEach((log, index) => {
         const target = users.find(({ _id }) => _id === log.targetUserId);

         expect(Object.keys(shapeOf(log))).toEqual(Object.keys(shapeOf(realLogs[0])));
         expect(AdminActionLog.schema.path('action').enumValues).toContain(log.action);
         expect(log).toMatchObject({ adminUsername: 'Sana Admin', targetUsername: target.username });
         expect(log.createdAt > target.createdAt).toBe(true);
         if (index) expect(log.createdAt < logs[index - 1].createdAt).toBe(true);
      });

      // Who was banned last and not unbanned is still banned in the list.
      const isBanned = ({ _id }) => logs.find(({ targetUserId, action }) => (
         targetUserId === _id && action !== 'cancel_subscription'
      ))?.action === 'ban_user';
      users.forEach((user) => expect({ name: user.username, isBanned: isBanned(user) })
         .toEqual({ name: user.username, isBanned: user.isBanned }));

      const second = (await call('get', '/audit-log?limit=4&page=3', demo)).body;
      expect(second.logs.map(({ _id }) => _id)).toEqual([logs[8]._id]);
      expect(second.pagination).toEqual({ totalItems: 9, currentPage: 3, totalPages: 3 });
   });
});

describe('the catalogue for a demo account', () => {
   const titlesOf = (items) => items.map(({ title }) => title);

   it('has only the songs that everybody can see, in the form of the real list', async () => {
      await createSong('Hidden song', { visibility: 'private' });
      await createSong('Unlisted song', { visibility: 'unlisted' });
      await createSong('Switched off', { status: 'disabled' });
      await createSong('Deleted song', { isDeleted: true, deletedAt: new Date() });
      await createSong('Song one');
      await createSong('Song (two)');

      const { body } = await call('get', '/songs', demo);
      const forAdmin = (await call('get', '/songs', admin)).body;

      expect(titlesOf(body.songs)).toEqual(['Song (two)', 'Song one']);
      expect(body).toMatchObject({ success: true, isDemo: true, pagination: { totalItems: 2 } });
      expect(body.songs[0].artist).toEqual({
         _id: String(real.artist._id), username: 'charts', avatar: 'https://ik.example.com/charts.png'
      });
      expect(JSON.stringify(body)).not.toContain('secret-file');
      expect(shapeOf(body.songs[0])).toEqual(shapeOf(forAdmin.songs[0]));
      expect(forAdmin.pagination.totalItems).toBe(5);

      const search = async (query) => titlesOf((await call('get', `/songs?${query}`, demo)).body.songs);
      expect(await search('search=ONE')).toEqual(['Song one']);
      expect(await search('search=(t')).toEqual(['Song (two)']); // half a pattern, but good text
      expect(await search('search=charts')).toEqual(['Song (two)', 'Song one']);
      expect(await search('search=hidden')).toEqual([]);
      expect(await search('limit=1&page=2')).toEqual(['Song one']);
   });

   it('has only public albums, with only the public songs in them', async () => {
      const open = await createSong('Open song', { coverUrl: 'https://ik.example.com/open.png' });
      const hidden = await createSong('Hidden song', { visibility: 'private' });
      const deleted = await createSong('Deleted song', { isDeleted: true, deletedAt: new Date() });
      await createAlbum('Hidden album', [open], { visibility: 'private' });
      await createAlbum('Deleted album', [open], { isDeleted: true, deletedAt: new Date() });
      await createAlbum('Switched off', [open], { status: 'disabled' });
      await createAlbum('First album', [open]);
      await createAlbum('Second album', [hidden, open, deleted]);

      const { body } = await call('get', '/albums', demo);
      const forAdmin = (await call('get', '/albums', admin)).body;

      expect(titlesOf(body.albums)).toEqual(['Second album', 'First album']);
      expect(titlesOf(body.albums[0].musics)).toEqual(['Open song']);
      expect(shapeOf(body.albums[0])).toEqual(shapeOf(forAdmin.albums[0]));
      expect(body).toMatchObject({ isDemo: true, pagination: { totalItems: 2, currentPage: 1, totalPages: 1 } });

      const search = async (query) => titlesOf((await call('get', `/albums?${query}`, demo)).body.albums);
      expect(await search('search=first')).toEqual(['First album']);
      expect(await search('search=charts&limit=1&page=2')).toEqual(['First album']);
      expect(await search('search=hidden')).toEqual([]);
   });

   it('has three invented playlists with public songs, and never a real one', async () => {
      await createSong('Hidden song', { visibility: 'private' });
      for (const title of ['One', 'Two', 'Three', 'Four']) await createSong(title);
      real.playlist.songs = await Music.find({ title: 'One' }).distinct('_id');
      await real.playlist.save();

      const { body } = await call('get', '/playlists', demo);
      const forAdmin = (await call('get', '/playlists', admin)).body;
      const invented = (await call('get', '/users', demo)).body.users;

      expect(body).toMatchObject({ isDemo: true, pagination: { totalItems: 3, currentPage: 1, totalPages: 1 } });
      expect(titlesOf(body.playlists.flatMap(({ songs }) => songs)).sort()).toEqual(['Four', 'One', 'Three', 'Two']);
      body.playlists.forEach((playlist) => {
         expect(shapeOf(playlist)).toEqual(shapeOf(forAdmin.playlists[0]));
         expect(invented).toContainEqual(expect.objectContaining({ _id: playlist.user._id, username: playlist.user.username }));
      });

      const search = async (query) => titlesOf((await call('get', `/playlists?${query}`, demo)).body.playlists);
      expect(await search('search=RAIN')).toEqual(['Songs for the rain']);
      expect(await search('search=emma%20wilson')).toEqual(['Late night drive']);
      expect(await search('search=mixtape')).toEqual([]);
      expect(await search('limit=2&page=2')).toEqual(['Family wedding']);
   });

   it('is empty, not broken, while there are no songs', async () => {
      for (const path of ['/songs', '/albums', '/playlists']) await call('get', path, demo).expect(200);
   });
});

describe('the real admin area', () => {
   it('is closed for guests and for everybody who is no admin', async () => {
      const artist = await createAuthedUser({ role: 'artist', artistVerification: { status: 'approved', isVerified: true } });
      const before = await dumpDatabase();

      for (const route of listRoutes(adminRoutes)) {
         expect({ ...route, status: (await callRoute(route, { cookie: '' })).status }).toEqual({ ...route, status: 401 });
         const res = await callRoute(route, artist);
         expect({ ...route, status: res.status, message: res.body.message }).toEqual({ ...route, status: 403, message: 'Admin only' });
      }

      expect(await dumpDatabase()).toBe(before);
   });

   it('shows an admin the real people, not the invented ones', async () => {
      const read = async (path) => (await call('get', path, admin).expect(200)).body;

      const { users } = await read('/users');
      expect(users.map(({ username }) => username).sort()).toEqual(['charts', 'demo_0a1b2c3d', 'realboss', 'realfriend']);
      expect((await read('/artists/pending')).artists.map(({ username }) => username)).toEqual(['realfriend']);
      expect((await read('/audit-log')).logs.map(({ targetUsername }) => targetUsername)).toEqual(['realfriend']);
      expect((await read('/playlists')).playlists.map(({ title }) => title)).toEqual(['Mixtape for Realfriend']);
      expect(await read('/users')).not.toHaveProperty('isDemo');
   });

   it('still lets an admin act', async () => {
      await call('patch', `/users/${real.listener._id}/ban`, admin).expect(200);

      expect((await User.findById(real.listener._id)).isBanned).toBe(true);
      expect(outside[0]).toHaveBeenCalledTimes(1); // the plan at Stripe ends too
   });
});
