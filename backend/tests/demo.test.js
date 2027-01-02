const crypto = require('crypto');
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
const mockListFolders = jest.fn();
jest.mock('@imagekit/nodejs', () => {
   const ImageKit = jest.requireActual('@imagekit/nodejs');
   return jest.fn((options) => ({
      files: { upload: mockUpload },
      folders: { delete: mockDeleteFolder },
      assets: { list: mockListFolders },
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
const limits = require('../src/config/limits');
const logger = require('../src/config/logger');
const { fileTypeFromBuffer } = require('file-type');
const { BadRequestError, InternalServerError, APIConnectionTimeoutError } = jest.requireActual('@imagekit/nodejs');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TOO_OLD = 7 * 24 + 1; // hours

// The content of a test file is one word. This says what the word stands for.
const FILE_TYPES = {
   png: { mime: 'image/png', ext: 'png' },
   jpg: { mime: 'image/jpeg', ext: 'jpg' },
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
const uploadAvatar = (visitor, content = 'png') => call('post', '/users/me/avatar', visitor)
   .attach('avatar', Buffer.from(content), { filename: 'me.png', contentType: 'image/png' });
const uploadSong = (visitor, content = 'mp3') => call('post', '/music/upload', visitor)
   .field('title', 'Garage take')
   .attach('music', Buffer.from(content), { filename: 'take.mp3', contentType: 'audio/mpeg' });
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

// Older than any account of startDemo and makeOlder.
const makeOldAccounts = (count, fields) => User.insertMany(Array.from({ length: count }, () => {
   const username = `old_${crypto.randomUUID()}`;
   return { username, email: `${username}@demo.invalid`, isDemo: true, createdAt: new Date(Date.now() - 30 * DAY_MS), ...fields };
}));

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
   mockListFolders.mockReset().mockResolvedValue([]);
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

   it('tells the visitor when the account ends, and changes nothing for others', async () => {
      const visitor = await startDemo();
      const real = await createRealUser();
      const getUser = async ({ cookie }) => (await call('get', '/users/me', { cookie })).body.user;
      const read = async ({ id }) => JSON.parse(JSON.stringify(await User.findById(id)));

      const { createdAt, ...demo } = await read(visitor);
      const demoEndsAt = new Date(Date.parse(createdAt) + 7 * DAY_MS).toISOString();
      expect(await getUser(visitor)).toEqual({ ...demo, createdAt, demoEndsAt });

      expect(Object.keys(await getUser(real))).not.toContain('demoEndsAt');
      expect(await getUser(real)).toEqual(await read(real));
   });

   it('starts with the songs everybody knows, the most played ones first', async () => {
      const [{ artist }] = await seedSongs(12);
      await Music.updateMany({}, { playCount: 900 });
      const known = await Music.insertMany(Array.from({ length: 11 }, (_, index) => ({
         source: 'youtube',
         youtubeId: `known-${String(index).padStart(5, '0')}`,
         title: `Known ${index}`,
         artistName: 'A singer',
         artist,
         status: 'active',
         playCount: index
      })));

      const { id } = await startDemo();

      const mostPlayed = known.reverse().map((song) => String(song._id));
      const playlists = await Playlist.find({ user: id }).sort({ _id: 1 });
      expect(playlists.flatMap(({ songs }) => songs.map(String))).toEqual(mostPlayed.slice(0, 10));
      const likes = await Like.find({ user: id });
      expect(likes.map(({ song }) => String(song)).sort()).toEqual(mostPlayed.slice(0, 4).sort());
      const plays = await History.find({ user: id }).sort({ playedAt: -1 });
      expect(plays.map(({ song }) => String(song))).toEqual(mostPlayed.slice(0, 6));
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
      const { playlist } = (await makePlaylist(artist)).body;

      expect([music.visibility, album.visibility, playlist.isPublic]).toEqual(['public', 'public', true]);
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
         [403, 'get', `/playlists/${playlist._id}`],
         [200, 'get', '/notifications']
      ];
      for (const [status, method, path, body] of requests) {
         const res = await call(method, path, other).send(body);

         expect({ path, status: res.status }).toEqual({ path, status });
         expect(res.text).not.toMatch(/garage|take\.mp3/i);
         expect(res.text).not.toContain(visitor.username);
      }

      // The visitor sees it in all these places.
      const own = await call('get', `/playlists/${playlist._id}`, visitor);
      expect(own.body.playlist.songs.map(({ title }) => title)).toEqual(['Garage take']);
      expect((await call('post', '/queue/add', visitor).send({ songId: music._id })).status).toBe(200);
      expect((await call('post', '/likes/like', visitor).send({ songId: music._id })).status).toBe(201);
      expect((await call('post', `/music/play/${music._id}`, visitor)).status).toBe(200);
   });

   it('has only private playlists, whatever the visitor sends', async () => {
      await seedSongs(4);
      const visitor = await startDemo();

      const { playlist } = (await makePlaylist(visitor).field('isPublic', 'true')).body;
      await call('post', '/playlists', visitor).send({ title: 'As JSON', isPublic: true }).expect(201);
      await call('post', '/playlists', visitor).send({ title: 'Not said' }).expect(201);
      await call('put', `/playlists/${playlist._id}`, visitor).send({ title: 'New name', isPublic: true }).expect(200);

      // The two of the start and the three from here.
      const playlists = await Playlist.find({ user: visitor.id });
      expect(playlists.map(({ isPublic }) => isPublic)).toEqual(Array(5).fill(false));
      await call('get', `/playlists/${playlist._id}`, visitor).expect(200);
   });

   it('takes a playlist from the time when they were public out of the public with the first change', async () => {
      const [visitor, real] = [await startDemo(), await createRealUser()];
      const isPublicAfterPicture = async ({ id, cookie }) => {
         const { _id } = await Playlist.create({ user: id, title: 'From before', isPublic: true });
         return (await addCover(call('put', `/playlists/${_id}`, { cookie })).expect(200)).body.playlist.isPublic;
      };

      expect(await isPublicAfterPicture(visitor)).toBe(false);
      expect(await isPublicAfterPicture(real)).toBe(true);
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

   it.each([
      ['a song', 'songs', (visitor) => uploadSong(visitor)],
      ['a song with a cover', 'songs', (visitor) => addCover(uploadSong(visitor))],
      ['the cover of a playlist', 'playlist-covers', (visitor) => addCover(makePlaylist(visitor))]
   ])('are not saved for %s when the account goes during the upload', async (name, folder, send) => {
      const visitor = await startDemo();
      const upload = mockUpload.getMockImplementation();
      mockUpload.mockImplementationOnce(async (file) => {
         await User.deleteOne({ _id: visitor.id });
         return upload(file);
      });

      const res = await send(visitor);

      expect(res.status).toBe(401);
      expect(res.body.message).toBe('This account no longer exists');
      // No file came into the folders of everybody.
      expect(usedFolders()).toEqual([`/demo/${visitor.id}/${folder}`]);
      expect(await countData(visitor.id)).toMatchObject({ songs: 0, playlists: 0 });
   });

   it('cannot be sent as an address or as text, also not by real people', async () => {
      const artist = await createRealArtist();
      const visitor = await startDemo();
      const { music } = (await uploadSong(artist)).body;
      const { music: demoSong } = (await uploadSong(visitor)).body;
      mockUpload.mockClear();

      for (const [account, songId] of [[artist, music._id], [visitor, demoSong._id]]) {
         for (const cover of [
            { url: 'https://tracker.example.net/pixel.gif' },
            { buffer: '<script>alert(1)</script>', originalname: 'page.html' }
         ]) {
            const title = `Cover ${Object.keys(cover)[0]}`;
            const made = await call('post', '/playlists', account).send({ title, cover }).expect(201);
            const changed = await call('put', `/playlists/${made.body.playlist._id}`, account).send({ cover }).expect(200);
            const album = await call('post', '/music/album', account).send({ title, musics: [songId], cover }).expect(201);

            expect([made.body.playlist, changed.body.playlist, album.body.album].map(({ coverUrl }) => coverUrl)).toEqual(['', '', '']);
         }
      }
      expect(mockUpload).not.toHaveBeenCalled();
   });

   it('must be real images, also where the browser is believed, and also from real people', async () => {
      const artist = await createRealArtist();
      const visitor = await startDemo();
      const { music } = (await uploadSong(artist)).body;
      const { album } = (await makeAlbum(artist, music._id)).body;
      const { playlist } = (await makePlaylist(artist, 'No cover yet')).body;
      mockUpload.mockClear();

      for (const content of ['<script>alert(1)</script>', 'mp3']) {
         for (const send of [
            () => makePlaylist(visitor),
            () => makePlaylist(artist),
            () => call('put', `/playlists/${playlist._id}`, artist),
            () => call('post', '/music/album', artist).field('title', 'Another album').field('musics', String(music._id)),
            () => call('patch', `/music/albums/${album._id}`, artist),
            () => call('patch', `/music/${music._id}`, artist)
         ]) {
            const res = await addCover(send(), content);

            expect(res.status).toBe(400);
            expect(res.body.message).toBe('Only JPEG, PNG and WebP images are allowed');
         }
      }
      expect(mockUpload).not.toHaveBeenCalled();
   });

   it('get the ending of their content, so a web page that begins like an image is no page', async () => {
      for (const account of [await startDemo(), await createRealUser()]) {
         for (const filename of ['page.html', 'page.jpg.svg', '.html', 'page', 'photo.jpeg']) {
            const { playlist } = (await makePlaylist(account, filename)
               .attach('cover', Buffer.from('jpg'), { filename, contentType: 'image/jpeg' })
               .expect(201)).body;

            expect(playlist.coverUrl).toMatch(/\.jpg$/);
         }
      }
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

   it('has no second round while the account lives', async () => {
      const visitor = await startDemo();
      await uploadAvatar(visitor).expect(200);

      const { demoEndsAt } = (await call('get', '/users/me', visitor)).body.user;
      const { expiresAt } = await RequestCount.findById(`demo-upload:${visitor.id}`);

      expect(expiresAt.getTime()).toBeGreaterThanOrEqual(Date.parse(demoEndsAt));
   });

   it('is not used up by requests that store no file', async () => {
      const visitor = await startDemo();
      const { music } = (await uploadSong(visitor)).body;

      for (let index = 0; index < 12; index += 1) await makePlaylist(visitor, `Mix ${index}`).expect(201);
      await makeAlbum(visitor, music._id).expect(201);
      await call('patch', `/music/${music._id}`, visitor).send({ title: 'New name' }).expect(200);
      await addCover(call('post', '/playlists', visitor)).expect(400); // no title

      expect(await RequestCount.find({}).sort('_id').lean()).toMatchObject([
         { _id: 'demo-upload-total:all', count: 1 },
         { _id: `demo-upload:${visitor.id}`, count: 1 }
      ]);
   });

   it('is not used up by files that are refused, in all eight ways to send one', async () => {
      const visitor = await startDemo();
      const { music } = (await uploadSong(visitor)).body;
      const { album } = (await makeAlbum(visitor, music._id)).body;
      const { playlist } = (await makePlaylist(visitor)).body;
      const before = await RequestCount.find({}).lean();
      mockUpload.mockClear();

      const ways = [
         () => uploadAvatar(visitor, 'gif'),
         () => uploadSong(visitor, 'gif'),
         () => addCover(uploadSong(visitor), 'gif'),
         () => addCover(call('patch', `/music/${music._id}`, visitor), 'gif'),
         () => addCover(makeAlbum(visitor, music._id), 'gif'),
         () => addCover(call('patch', `/music/albums/${album._id}`, visitor), 'gif'),
         () => addCover(makePlaylist(visitor, 'Second mix'), 'gif'),
         () => addCover(call('put', `/playlists/${playlist._id}`, visitor), 'gif')
      ];
      for (const send of ways) expect((await send()).status).toBe(400);

      expect(await RequestCount.find({}).lean()).toEqual(before);
      expect(mockUpload).not.toHaveBeenCalled();
   });

   it('is not used up by requests that are refused before a file is sent', async () => {
      const visitor = await startDemo();
      const artist = await createRealArtist();
      const { music } = (await uploadSong(artist)).body;
      const { album } = (await makeAlbum(artist, music._id)).body;
      const { playlist } = (await makePlaylist(artist, 'Theirs')).body;
      await makePlaylist(visitor, 'Party').expect(201);
      const unknown = String(new User()._id);
      mockUpload.mockClear();

      const refused = [
         [409, () => makePlaylist(visitor, 'Party')],
         [403, () => call('put', `/playlists/${playlist._id}`, visitor)],
         [404, () => call('put', `/playlists/${unknown}`, visitor)],
         [403, () => call('patch', `/music/${music._id}`, visitor)],
         [403, () => call('patch', `/music/albums/${album._id}`, visitor)],
         [403, () => makeAlbum(visitor, music._id)],
         [404, () => makeAlbum(visitor, unknown)],
         [400, () => uploadSong(visitor).field('status', 'nonsense')]
      ];
      for (const [status, send] of refused) await addCover(send()).expect(status);

      expect(mockUpload).not.toHaveBeenCalled();
      expect(await RequestCount.find({ _id: /^demo-upload/ }).lean()).toEqual([]);
   });

   it('comes back for a file that ImageKit refuses, but not after a timeout', async () => {
      const visitor = await startDemo();
      const used = async () => (await RequestCount.find({ _id: /^demo-upload/ }).sort('_id').lean()).map(({ count }) => count);
      const refusal = new InternalServerError(503, {}, 'Service unavailable');

      mockUpload.mockRejectedValueOnce(new BadRequestError(400, {}, 'Not a valid file'));
      await uploadAvatar(visitor).expect(500);
      mockUpload.mockRejectedValueOnce(refusal);
      await addCover(uploadSong(visitor)).expect(500);
      expect(await used()).toEqual([0, 0]);

      // The song is stored, only its cover is refused.
      mockUpload.mockImplementationOnce(mockUpload.getMockImplementation()).mockRejectedValueOnce(refusal);
      await addCover(uploadSong(visitor)).expect(500);
      expect(await used()).toEqual([1, 1]);

      // Nobody knows whether this one is stored.
      mockUpload.mockRejectedValueOnce(new APIConnectionTimeoutError());
      await uploadAvatar(visitor).expect(500);
      expect(await used()).toEqual([2, 2]);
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

describe('the room of all demo accounts together', () => {
   const TOTAL = 'demo-upload-total:all';
   const fill = (count) => RequestCount.create({ _id: TOTAL, count, expiresAt: new Date(Date.now() + HOUR_MS) });
   const countOf = async (id) => (await RequestCount.findById(id))?.count;

   it('is 100 files, and a refused request takes no place', async () => {
      await fill(97);
      const [first, second] = [await startDemo(), await startDemo()];

      await addCover(uploadSong(first)).expect(201);
      // One place is left. Two files do not fit, but one still does.
      await addCover(uploadSong(second)).expect(429);
      await uploadAvatar(second).expect(200);

      const full = await uploadAvatar(second);
      expect(full.status).toBe(429);
      expect(full.body).toEqual({
         success: false,
         message: 'The demo has no more room for files today. Try again tomorrow, or create a free account.'
      });
      expect(mockUpload).toHaveBeenCalledTimes(3);
      expect(await countOf(TOTAL)).toBe(100);
      expect(await countOf(`demo-upload:${second.id}`)).toBe(1);

      // Real people do not notice it.
      await uploadAvatar(await createRealUser()).expect(200);
      expect(await countOf(TOTAL)).toBe(100);
   });

   it('holds when many requests come at the same moment', async () => {
      await fill(95);
      const visitors = [await startDemo(), await startDemo()];

      const answers = await Promise.all(Array.from({ length: 20 }, (_, index) => uploadAvatar(visitors[index % 2])));

      const statuses = answers.map(({ status }) => status).sort();
      expect(statuses).toEqual([...Array(5).fill(200), ...Array(15).fill(429)]);
      expect(mockUpload).toHaveBeenCalledTimes(5);
      expect(await countOf(TOTAL)).toBe(100);
      const own = await Promise.all(visitors.map(({ id }) => countOf(`demo-upload:${id}`)));
      expect(own[0] + own[1]).toBe(5);
   });

   it('is new after 24 hours', async () => {
      await uploadAvatar(await startDemo()).expect(200);

      const { expiresAt } = await RequestCount.findById(TOTAL);
      expect(Math.abs(expiresAt - Date.now() - DAY_MS)).toBeLessThan(HOUR_MS);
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
   it('removes demo accounts after 7 days with all their data, and nothing else', async () => {
      const [song] = await seedSongs(4);
      const old = await startDemo();
      const young = await startDemo();
      const { music } = (await uploadSong(old)).body;
      await makeAlbum(old, music._id).expect(201);
      await uploadSong(young).expect(201);
      await call('post', '/queue/add', old).send({ songId: song._id });
      await Notification.create({ recipientId: old.id, type: 'admin_alert', title: 'Hello', message: 'Hello' });
      await makeOlder(old.id, TOO_OLD);
      await makeOlder(young.id, TOO_OLD - 2);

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
      await makeOlder(old.id, TOO_OLD);

      await startDemo();

      expect(deletedFolders()).toEqual([`/demo/${old.id}`]);
      expect((await countData(old.id)).users).toBe(0);
   });

   it('deletes the files first and the account last', async () => {
      const old = await startDemo();
      await uploadSong(old).expect(201);
      await makeOlder(old.id, TOO_OLD);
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
      await makeOlder(old.id, TOO_OLD);
      await makeOlder(other.id, TOO_OLD);
      const before = await countData(old.id);
      const error = jest.spyOn(logger, 'error');
      mockDeleteFolder.mockRejectedValueOnce(new Error('ImageKit is away'));

      await startDemo();

      expect(await countData(old.id)).toEqual(before);
      expect((await countData(other.id)).users).toBe(0);
      expect(error).toHaveBeenCalledWith(
         expect.objectContaining({ userId: old.id, err: expect.any(Error) }),
         'The files of a demo account could not be deleted'
      );
      error.mockRestore();

      await startDemo();
      expect((await countData(old.id)).users).toBe(0);
   });

   it('finishes every account on its own, a slow folder does not hold up the others', async () => {
      const [old, slow] = [await startDemo(), await startDemo()];
      for (const account of [old, slow]) {
         await uploadAvatar(account).expect(200);
         await makeOlder(account.id, TOO_OLD);
      }
      let isOldThere = true;
      mockDeleteFolder.mockImplementation(async ({ folderPath }) => {
         if (!folderPath.endsWith(slow.id)) return;
         for (let tries = 0; tries < 60 && isOldThere; tries += 1) {
            await new Promise((resolve) => setTimeout(resolve, 50));
            isOldThere = Boolean(await User.exists({ _id: old.id }));
         }
      });

      await startDemo();

      expect(isOldThere).toBe(false);
   });

   it('deletes the files of 5 accounts at one start, the others wait', async () => {
      await makeOldAccounts(7, { avatar: 'https://ik.example.com/me.png' });
      await makeOldAccounts(2);
      const countOld = () => User.countDocuments({ username: /^old_/ });

      await startDemo();
      expect(mockDeleteFolder).toHaveBeenCalledTimes(5);
      expect(await countOld()).toBe(2);

      await startDemo();
      expect(mockDeleteFolder).toHaveBeenCalledTimes(7);
      expect(await countOld()).toBe(0);
   });

   it('goes on when the files of many accounts can never be deleted', async () => {
      const stuck = (await makeOldAccounts(51, { avatar: 'https://ik.example.com/me.png' })).map(({ id }) => `/demo/${id}`);
      mockDeleteFolder.mockImplementation(async ({ folderPath }) => {
         if (stuck.includes(folderPath)) throw new Error('No permission');
      });
      // They come behind the others, because they are not as old.
      const [good, empty] = [await startDemo(), await startDemo()];
      await uploadAvatar(good).expect(200);
      await makeOlder(good.id, TOO_OLD);
      await makeOlder(empty.id, TOO_OLD);

      await startDemo();
      expect((await countData(empty.id)).users).toBe(0);

      // Which five come next is a matter of chance, so the test helps it a little.
      const chance = jest.spyOn(Math, 'random').mockReturnValue(0.99);
      await startDemo();
      chance.mockRestore();
      expect((await countData(good.id)).users).toBe(0);
   });
});

describe('folders at ImageKit without an account', () => {
   const newId = () => String(new User()._id);
   const makeFolder = (name, hours = TOO_OLD) => ({
      name,
      createdAt: new Date(Date.now() - hours * HOUR_MS).toISOString()
   });

   // The clean-up only looks for them when it has found an old account.
   const cleanUp = async (folders) => {
      await makeOldAccounts(1);
      mockListFolders.mockResolvedValueOnce(folders);
      return startDemo();
   };

   it('are deleted, and before that the data that was saved too late', async () => {
      const id = newId();
      await Music.create({ title: 'Too late', artist: id, fileId: 'late', filePath: `/demo/${id}/songs/late.mp3` });
      let whileDeletingFiles;
      mockDeleteFolder.mockImplementation(async () => { whileDeletingFiles = await countData(id); });

      await cleanUp([makeFolder(id)]);

      expect(deletedFolders()).toEqual([`/demo/${id}`]);
      expect(whileDeletingFiles.songs).toBe(0);
   });

   it('stay when the name is not exactly a user ID', async () => {
      // In capital letters it still finds the data of this artist.
      const artist = await createRealUser({
         _id: 'abcdefabcdefabcdefabcdef',
         role: 'artist',
         artistVerification: { status: 'approved', isVerified: true }
      });
      await uploadSong(artist).expect(201);
      const before = await countData(artist.id);

      const names = ['', undefined, null, '.', '..', 'covers', newId().slice(1), `${newId()}0`, `${newId()}/..`, `${newId()}\n`, artist.id.toUpperCase()];
      const good = newId();
      await cleanUp([...names, good].map((name) => makeFolder(name)));

      // They also do not stop the others.
      expect(deletedFolders()).toEqual([`/demo/${good}`]);
      expect(await countData(artist.id)).toEqual(before);
   });

   it('stay as long as a demo can live, or when nobody knows how old they are', async () => {
      await cleanUp([
         makeFolder(newId(), TOO_OLD - 2),
         { name: newId() },
         { name: newId(), createdAt: null },
         { name: newId(), createdAt: '' },
         { name: newId(), createdAt: 'long ago' }
      ]);

      expect(mockDeleteFolder).not.toHaveBeenCalled();
   });

   it('stay for 7 days, also when this copy of the app has a shorter demo', async () => {
      const shortDemo = jest.replaceProperty(limits, 'demoLifetimeMs', 60 * 1000);
      await cleanUp([makeFolder(newId(), 1), makeFolder(newId(), TOO_OLD - 2)]);
      shortDemo.restore();

      expect(mockDeleteFolder).not.toHaveBeenCalled();
   });

   it('are not those of a living account', async () => {
      const [visitor, real] = [await startDemo(), await createRealArtist()];
      for (const account of [visitor, real]) await uploadSong(account).expect(201);
      const read = () => Promise.all([visitor, real].map(({ id }) => countData(id)));
      const before = await read();

      await cleanUp([makeFolder(visitor.id), makeFolder(real.id)]);

      expect(mockDeleteFolder).not.toHaveBeenCalled();
      expect(await read()).toEqual(before);
   });

   it('go 5 at one start', async () => {
      await cleanUp(Array.from({ length: 8 }, () => makeFolder(newId())));

      expect(new Set(deletedFolders()).size).toBe(5);
   });

   it('never stop a visitor who starts the demo', async () => {
      const error = jest.spyOn(logger, 'error');
      const [first, second] = [newId(), newId()];

      mockDeleteFolder.mockRejectedValueOnce(new Error('ImageKit is away'));
      await cleanUp([makeFolder(first), makeFolder(second)]);
      expect(deletedFolders().sort()).toEqual([`/demo/${first}`, `/demo/${second}`].sort());
      expect(error).toHaveBeenCalledTimes(1);

      await makeOldAccounts(1);
      mockListFolders.mockRejectedValueOnce(new Error('ImageKit is away'));
      await startDemo();
      expect(error).toHaveBeenLastCalledWith(
         { err: expect.any(Error) },
         'The leftover files of old demo accounts could not be deleted'
      );
      error.mockRestore();
   });

   it('are not looked for while no account is old', async () => {
      await startDemo();
      await startDemo();

      expect(mockListFolders).not.toHaveBeenCalled();
   });
});
