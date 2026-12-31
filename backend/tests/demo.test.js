const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');

jest.mock('../src/config/limits', () => ({
   ...jest.requireActual('../src/config/limits'),
   demoMaxAccounts: 3
}));

// Nothing in the demo may reach these two.
jest.mock('../src/services/stripe.service', () => ({
   createCheckoutSession: jest.fn(),
   changeSubscriptionPlan: jest.fn(),
   cancelStripeSubscription: jest.fn(),
   resumeStripeSubscription: jest.fn(),
   createBillingPortal: jest.fn(),
   getSubscription: jest.fn(),
   getCustomerSubscriptions: jest.fn()
}));
jest.mock('../src/services/email.service', () => ({
   sendPasswordResetEmail: jest.fn().mockResolvedValue(),
   sendVerificationEmail: jest.fn().mockResolvedValue()
}));

const outside = [
   jest.requireMock('../src/services/stripe.service'),
   jest.requireMock('../src/services/email.service')
].flatMap((service) => Object.values(service));

// Only the network of ImageKit is replaced. Our own storage.service runs,
// because it decides about the folders.
const mockUpload = jest.fn(async ({ folder, fileName }) => ({
   fileId: `id_${fileName}`,
   filePath: `${folder}/${fileName}`,
   url: `https://ik.example.com/${folder}/${fileName}`,
   size: 3
}));
const mockDeleteFolder = jest.fn();
jest.mock('@imagekit/nodejs', () => {
   const ImageKit = jest.requireActual('@imagekit/nodejs');
   return jest.fn((options) => ({
      files: { upload: mockUpload },
      folders: { delete: mockDeleteFolder },
      helper: new ImageKit(options).helper
   }));
});

const User = require('../src/models/user.model');
const Plan = require('../src/models/plan.model');
const Music = require('../src/models/music.model');
const Album = require('../src/models/album.model');
const Playlist = require('../src/models/playlist.model');
const Queue = require('../src/models/queue.model');
const Like = require('../src/models/like.model');
const History = require('../src/models/history.model');
const Notification = require('../src/models/notification.model');
const RefreshToken = require('../src/models/refreshToken.model');
const RequestCount = require('../src/models/requestCount.model');
const { loadPlanCache } = require('../src/services/planCache.service');
const logger = require('../src/config/logger');
const { fileTypeFromBuffer } = require('file-type');

const HOUR_MS = 60 * 60 * 1000;

// The content of a test file is one word. This says what the word stands for.
const FILE_TYPES = {
   png: { mime: 'image/png', ext: 'png' },
   mp3: { mime: 'audio/mpeg', ext: 'mp3' }
};
fileTypeFromBuffer.mockImplementation(async (buffer) => FILE_TYPES[buffer.toString()] ?? null);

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

const createRealUser = async (overrides) => {
   const { user, cookie } = await createAuthedUser(overrides);
   return { id: String(user._id), username: user.username, cookie: [cookie] };
};

const createRealArtist = () => createRealUser({
   role: 'artist',
   artistVerification: { status: 'approved', isVerified: true }
});

// Requests with a form. addCover puts a picture into one of them.
const uploadAvatar = (visitor) => call('post', '/users/me/avatar', visitor)
   .attach('avatar', Buffer.from('png'), { filename: 'me.png', contentType: 'image/png' });
const uploadSong = (visitor) => call('post', '/music/upload', visitor)
   .field('title', 'Garage take')
   .attach('music', Buffer.from('mp3'), { filename: 'take.mp3', contentType: 'audio/mpeg' });
const makeAlbum = (visitor, songId) => call('post', '/music/album', visitor)
   .field('title', 'Garage album')
   .field('musics', String(songId));
const makePlaylist = (visitor, title = 'My mix') => call('post', '/playlists', visitor).field('title', title);
const addCover = (req, content = 'png') => (
   req.attach('cover', Buffer.from(content), { filename: 'cover.png', contentType: 'image/png' })
);

// For example "/demo/<id>/songs" and "/demo/<id>".
const usedFolders = () => mockUpload.mock.calls.map(([{ folder }]) => folder);
const deletedFolders = () => mockDeleteFolder.mock.calls.map(([{ folderPath }]) => folderPath);

const makeOlder = (id, hours) => User.collection.updateOne(
   { _id: new User({ _id: id })._id },
   { $set: { createdAt: new Date(Date.now() - hours * HOUR_MS) } }
);

const countData = async (id) => ({
   users: await User.countDocuments({ _id: id }),
   songs: await Music.countDocuments({ artist: id }),
   albums: await Album.countDocuments({ artist: id }),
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
   jest.clearAllMocks();
   mockDeleteFolder.mockReset();
   await seedPlan('basic', 1);
   await seedPlan('max', 3);
   await seedPlan('pro', 2);
   await loadPlanCache();
});

afterEach(async () => {
   await clearDatabase();
   // True for every test in this file.
   outside.forEach((mock) => expect(mock).not.toHaveBeenCalled());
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
      expect(me.body.user).toMatchObject({
         isDemo: true,
         role: 'artist',
         artistVerification: { status: 'approved', isVerified: true }
      });
      // null: the plan does not end while the account is there.
      expect(me.body.user.subscription).toMatchObject({ plan: 'max', status: 'active', expiresAt: null });

      const playlists = await Playlist.find({ user: visitor.id });
      expect(playlists.map((playlist) => playlist.songs.length)).toEqual([5, 5]);
      expect(await countData(visitor.id)).toMatchObject({ likes: 4, plays: 6 });

      // The plan really counts: a premium song is free to play.
      const premium = await call('get', `/music/can-stream/${premiumSong._id}`, visitor);
      expect(premium.status).toBe(200);

      const features = await call('get', '/users/me/features', visitor);
      expect(features.body.features).toMatchObject({ plan: 'max', showAds: false, canDownload: true });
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

describe('the Artist Studio of a demo account', () => {
   it('is open: the visitor uploads a song, plays it and puts it on an album', async () => {
      const visitor = await startDemo();

      const song = (await addCover(uploadSong(visitor))).body.music;
      expect(song).toMatchObject({ title: 'Garage take', artist: visitor.id, status: 'active' });
      expect(song.coverUrl).toMatch(/cover\.png$/);
      const stream = await call('get', `/music/stream/${song._id}`, visitor);
      expect(stream.status).toBe(302);

      const { album } = (await makeAlbum(visitor, song._id)).body;
      expect((await call('patch', `/music/${song._id}`, visitor).send({ title: 'Second take' })).status).toBe(200);
      expect((await call('patch', `/music/albums/${album._id}`, visitor).send({ title: 'Second album' })).status).toBe(200);

      const mySongs = await call('get', '/music/my-songs', visitor);
      const myAlbums = await call('get', '/music/my-albums', visitor);
      expect(mySongs.body.songs.map(({ title }) => title)).toEqual(['Second take']);
      expect(myAlbums.body.albums.map(({ title }) => title)).toEqual(['Second album']);
      expect(myAlbums.body.albums[0].musics[0].title).toBe('Second take');
   });

   it('keeps songs and albums private, whatever the visitor sends', async () => {
      const visitor = await startDemo();
      const visibility = async (Model, id) => (await Model.findById(id)).visibility;

      const { music } = (await uploadSong(visitor).field('visibility', 'public')).body;
      expect(await visibility(Music, music._id)).toBe('private');
      await call('patch', `/music/${music._id}`, visitor).send({ visibility: 'public' }).expect(200);
      expect(await visibility(Music, music._id)).toBe('private');
      await call('patch', `/music/${music._id}`, visitor).field('visibility', 'unlisted').expect(200);
      expect(await visibility(Music, music._id)).toBe('private');

      const { album } = (await makeAlbum(visitor, music._id).field('visibility', 'public')).body;
      expect(await visibility(Album, album._id)).toBe('private');
      await call('patch', `/music/albums/${album._id}`, visitor).send({ visibility: 'public' }).expect(200);
      expect(await visibility(Album, album._id)).toBe('private');

      // Without the field nobody asked for "public", but that is the default.
      const { album: second } = (await call('post', '/music/album', visitor)
         .send({ title: 'No visibility', musics: [music._id] })).body;
      expect(await visibility(Album, second._id)).toBe('private');
   });

   it('lets a real artist decide about the visibility', async () => {
      const artist = await createRealArtist();

      const { music } = (await uploadSong(artist).field('visibility', 'public')).body;
      const { album } = (await makeAlbum(artist, music._id)).body;

      expect([music.visibility, album.visibility]).toEqual(['public', 'public']);
   });

   it('is invisible for everybody else', async () => {
      await seedSongs(2);
      const visitor = await startDemo();
      const { music } = (await uploadSong(visitor)).body;
      const { album } = (await makeAlbum(visitor, music._id)).body;
      const { playlist } = (await makePlaylist(visitor, 'Open list')).body;
      await call('post', '/playlists/add-song', visitor).send({ playlistId: playlist._id, songId: music._id }).expect(200);

      // With a plan, so that nothing is closed only because of the money.
      const other = await createRealUser({ subscription: { plan: 'max', billingInterval: 'monthly', status: 'active' } });
      const theirs = (await makePlaylist(other)).body.playlist;

      const requests = [
         [200, 'get', '/music/all-songs?limit=50'],
         [200, 'get', '/music/all-albums?limit=50'],
         [200, 'get', '/music/trending'],
         [200, 'get', '/music/search/songs?q=garage'],
         [200, 'get', '/music/search/artists?q=demo_'],
         [200, 'get', `/music/artist/${visitor.id}/songs`],
         [404, 'get', `/music/albums/${album._id}`],
         [403, 'get', `/music/can-stream/${music._id}`],
         [403, 'get', `/music/stream/${music._id}`],
         [403, 'get', `/music/download/${music._id}`],
         [404, 'post', `/music/play/${music._id}`],
         [200, 'get', '/music/history'],
         [404, 'post', '/queue/add', { songId: music._id }],
         [404, 'post', '/queue/set', { queue: [music._id] }],
         [200, 'get', '/queue/all'],
         [404, 'post', '/likes/like', { songId: music._id }],
         [200, 'get', '/likes/user'],
         [403, 'post', '/playlists/add-song', { playlistId: theirs._id, songId: music._id }],
         [200, 'get', `/playlists/${playlist._id}`],
         [200, 'get', '/notifications']
      ];
      for (const [status, method, path, body] of requests) {
         const res = await call(method, path, other).send(body);

         expect({ path, status: res.status }).toEqual({ path, status });
         expect(res.text).not.toMatch(/garage|take\.mp3/i);
         // A playlist can be shared with a link, so there stands who made it.
         if (path !== `/playlists/${playlist._id}`) expect(res.text).not.toContain(visitor.username);
      }

      // The visitor sees it in all these places.
      const own = await call('get', `/playlists/${playlist._id}`, visitor);
      expect(own.body.playlist.songs.map(({ title }) => title)).toEqual(['Garage take']);
      expect((await call('post', '/queue/add', visitor).send({ songId: music._id })).status).toBe(200);
      expect((await call('post', '/likes/like', visitor).send({ songId: music._id })).status).toBe(201);
      expect((await call('post', `/music/play/${music._id}`, visitor)).status).toBe(200);
   });

   it('tells only the visitor about an upload', async () => {
      await createRealUser({ role: 'admin' });
      const visitor = await startDemo();

      const { music } = (await uploadSong(visitor)).body;
      await makeAlbum(visitor, music._id).expect(201);

      const recipients = (await Notification.find({}).lean()).map(({ recipientId }) => String(recipientId));
      expect(recipients).toEqual([visitor.id, visitor.id]);
   });
});

describe('the files of a demo account', () => {
   it('all go into one folder of this account', async () => {
      const visitor = await startDemo();

      await uploadAvatar(visitor).expect(200);
      const { music } = (await addCover(uploadSong(visitor)).expect(201)).body;
      await addCover(call('patch', `/music/${music._id}`, visitor)).expect(200);
      const { album } = (await addCover(makeAlbum(visitor, music._id)).expect(201)).body;
      await addCover(call('patch', `/music/albums/${album._id}`, visitor)).expect(200);
      const { playlist } = (await addCover(makePlaylist(visitor)).expect(201)).body;
      const changed = await addCover(call('put', `/playlists/${playlist._id}`, visitor)).expect(200);

      const folder = `/demo/${visitor.id}`;
      expect(usedFolders()).toEqual([
         `${folder}/avatars`,
         `${folder}/songs`,
         `${folder}/covers`,
         `${folder}/covers`,
         `${folder}/covers`,
         `${folder}/covers`,
         `${folder}/playlist-covers`,
         `${folder}/playlist-covers`
      ]);
      expect(changed.body.playlist.coverUrl).toContain(`${folder}/playlist-covers/`);

      // And every one of them is counted.
      expect((await RequestCount.findById(`demo-upload:${visitor.id}`)).count).toBe(8);
   });

   it('are not mixed with the files of real people', async () => {
      const artist = await createRealArtist();

      await uploadAvatar(artist).expect(200);
      const { music } = (await addCover(uploadSong(artist)).expect(201)).body;
      await addCover(makeAlbum(artist, music._id)).expect(201);
      await addCover(makePlaylist(artist)).expect(201);

      expect(usedFolders()).toEqual(['avatars', 'songs', 'covers', 'covers', 'playlist-covers']);
   });

   it('must be real images, also where the browser is believed', async () => {
      const visitor = await startDemo();

      for (const content of ['<script>alert(1)</script>', 'mp3']) {
         const res = await addCover(makePlaylist(visitor), content);

         expect(res.status).toBe(400);
         expect(res.body.message).toBe('Only JPEG, PNG and WebP images are allowed');
      }
      expect(mockUpload).not.toHaveBeenCalled();
   });
});

describe('the room of a demo account', () => {
   it('is 12 files, and a song with a cover is two of them', async () => {
      const visitor = await startDemo();

      for (let index = 0; index < 5; index += 1) await addCover(uploadSong(visitor)).expect(201);
      await uploadAvatar(visitor).expect(200);

      // One place is left. Two files do not fit, but one still does.
      await addCover(uploadSong(visitor)).expect(429);
      await uploadAvatar(visitor).expect(200);

      const full = await uploadAvatar(visitor);
      expect(full.status).toBe(429);
      expect(full.body).toEqual({
         success: false,
         message: 'The demo has room for 12 files. Create a free account to upload more.'
      });
      expect(mockUpload).toHaveBeenCalledTimes(12);
      expect(await Music.countDocuments({ artist: visitor.id })).toBe(5);
   });

   it('holds when 20 requests come at the same moment', async () => {
      const visitor = await startDemo();

      const answers = await Promise.all(Array.from({ length: 20 }, () => uploadAvatar(visitor)));

      const statuses = answers.map(({ status }) => status).sort();
      expect(statuses).toEqual([...Array(12).fill(200), ...Array(8).fill(429)]);
      expect(mockUpload).toHaveBeenCalledTimes(12);
   });

   it('is not used up by requests that store no file', async () => {
      const visitor = await startDemo();
      const { music } = (await uploadSong(visitor)).body;

      for (let index = 0; index < 12; index += 1) await makePlaylist(visitor, `Mix ${index}`).expect(201);
      await makeAlbum(visitor, music._id).expect(201);
      await call('patch', `/music/${music._id}`, visitor).send({ title: 'New name' }).expect(200);
      await addCover(call('post', '/playlists', visitor)).expect(400); // no title

      expect(await RequestCount.find({}).lean()).toMatchObject([{ _id: `demo-upload:${visitor.id}`, count: 1 }]);
   });

   it('is one for each visitor, and real people have no such limit', async () => {
      const first = await startDemo();
      const second = await startDemo();
      const real = await createRealUser();
      await RequestCount.create({ _id: `demo-upload:${first.id}`, count: 12, expiresAt: new Date(Date.now() + HOUR_MS) });

      await uploadAvatar(first).expect(429);
      await uploadAvatar(second).expect(200);
      for (let index = 0; index < 13; index += 1) await uploadAvatar(real).expect(200);

      expect(await RequestCount.exists({ _id: `demo-upload:${real.id}` })).toBeNull();
   });
});

describe('what a demo account may not do', () => {
   it.each([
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
      expect(mockUpload).not.toHaveBeenCalled();
   });

   it('change or delete the songs and albums of a real artist', async () => {
      const artist = await createRealArtist();
      const { music } = (await uploadSong(artist)).body;
      const { album } = (await makeAlbum(artist, music._id)).body;
      const read = () => Promise.all([Music.find({}).lean(), Album.find({}).lean()]);
      const before = await read();
      const visitor = await startDemo();

      for (const path of [`/music/${music._id}`, `/music/albums/${album._id}`]) {
         await call('patch', path, visitor).send({ title: 'Mine now' }).expect(403);
         await call('delete', path, visitor).expect(403);
      }
      await makeAlbum(visitor, music._id).expect(403);

      expect(await read()).toEqual(before);
   });

   it('gets no emails and cannot be used to log in', async () => {
      const visitor = await startDemo();
      const email = `${visitor.username}@demo.invalid`;

      await request(app).post('/api/auth/forgot-password').send({ email }).expect(200);
      await request(app).post('/api/auth/resend-verification').send({ email }).expect(200);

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
      const { music } = (await uploadSong(old)).body;
      await makeAlbum(old, music._id).expect(201);
      await uploadSong(young).expect(201);
      await call('post', '/queue/add', old).send({ songId: song._id });
      await Notification.create({ recipientId: old.id, type: 'admin_alert', title: 'Hello', message: 'Hello' });
      await makeOlder(old.id, 25);
      await makeOlder(young.id, 23);

      const real = await createRealArtist();
      const { music: realSong } = (await uploadSong(real)).body;
      await makeAlbum(real, realSong._id).expect(201);
      await uploadAvatar(real).expect(200);
      await addCover(makePlaylist(real, 'Keep me')).expect(201);
      await call('post', '/likes/like', real).send({ songId: song._id });
      await makeOlder(real.id, 1000);
      const realBefore = await countData(real.id);
      const youngBefore = await countData(young.id);

      await startDemo();

      expect(Object.values(await countData(old.id))).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
      expect(await countData(young.id)).toEqual(youngBefore);
      expect(await countData(real.id)).toEqual(realBefore);
      expect(realBefore).toMatchObject({ users: 1, songs: 1, albums: 1, playlists: 1, likes: 1 });
      expect(await Music.countDocuments({})).toBe(4 + 2);
      expect(deletedFolders()).toEqual([`/demo/${old.id}`]);

      // The browser of the old visitor still has its cookies.
      expect((await call('get', '/users/me', old)).status).toBe(401);
      expect((await call('post', '/auth/refresh-token', old)).status).toBe(401);
   });

   it('replaces the oldest demo account when there are too many', async () => {
      const visitors = [];
      for (let index = 0; index < 4; index += 1) visitors.push(await startDemo());

      const left = await User.find({ isDemo: true }).distinct('_id');
      expect(left.map(String).sort()).toEqual(visitors.slice(1).map((visitor) => visitor.id).sort());
      expect(mockDeleteFolder).not.toHaveBeenCalled();
   });

   it.each([
      ['a profile picture', uploadAvatar],
      ['a song that was deleted again', async (visitor) => {
         const { music } = (await uploadSong(visitor)).body;
         await call('delete', `/music/${music._id}`, visitor).expect(200);
      }],
      ['the cover of an album', async (visitor) => {
         const { music } = (await uploadSong(visitor)).body;
         await addCover(makeAlbum(visitor, music._id)).expect(201);
         await Music.deleteMany({ artist: visitor.id });
      }],
      ['the cover of a playlist', (visitor) => addCover(makePlaylist(visitor))]
   ])('finds %s', async (name, upload) => {
      const old = await startDemo();
      await upload(old);
      await makeOlder(old.id, 25);

      await startDemo();

      expect(deletedFolders()).toEqual([`/demo/${old.id}`]);
      expect((await countData(old.id)).users).toBe(0);
   });

   it('deletes the files first and the account last', async () => {
      const old = await startDemo();
      await uploadSong(old).expect(201);
      await makeOlder(old.id, 25);
      const before = await countData(old.id);

      let whileDeletingFiles;
      mockDeleteFolder.mockImplementation(async () => { whileDeletingFiles = await countData(old.id); });
      const database = jest.spyOn(Playlist, 'deleteMany').mockRejectedValueOnce(new Error('The database is away'));

      await request(app).post('/api/auth/demo').expect(500);
      expect(whileDeletingFiles).toEqual(before);
      expect((await countData(old.id)).users).toBe(1);

      database.mockRestore();
      await startDemo();
      expect(Object.values(await countData(old.id))).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
   });

   it('keeps an account whose files could not be deleted, and the visitor still gets the demo', async () => {
      const old = await startDemo();
      const other = await startDemo();
      await uploadSong(old).expect(201);
      await makeOlder(old.id, 25);
      await makeOlder(other.id, 25);
      const before = await countData(old.id);
      const warn = jest.spyOn(logger, 'warn');
      mockDeleteFolder.mockRejectedValueOnce(new Error('ImageKit is away'));

      await startDemo();

      expect(await countData(old.id)).toEqual(before);
      expect((await countData(other.id)).users).toBe(0);
      expect(warn).toHaveBeenCalledWith(
         expect.objectContaining({ userId: old.id, err: expect.any(Error) }),
         'The files of a demo account could not be deleted'
      );
      warn.mockRestore();

      await startDemo();
      expect((await countData(old.id)).users).toBe(0);
   });

   it('deletes the files of 5 accounts at one start, the others wait', async () => {
      const [day, hour] = [24 * HOUR_MS, HOUR_MS];
      await User.insertMany(Array.from({ length: 9 }, (_, index) => ({
         username: `demo_old_${index}`,
         email: `demo_old_${index}@demo.invalid`,
         isDemo: true,
         avatar: index < 7 ? 'https://ik.example.com/me.png' : '',
         createdAt: new Date(Date.now() - 2 * day - index * hour)
      })));
      const countOld = () => User.countDocuments({ username: /^demo_old_/ });

      await startDemo();
      expect(mockDeleteFolder).toHaveBeenCalledTimes(5);
      expect(await countOld()).toBe(2);

      await startDemo();
      expect(mockDeleteFolder).toHaveBeenCalledTimes(7);
      expect(await countOld()).toBe(0);
   });
});
