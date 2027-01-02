/**
 * Security regression tests.
 *
 * Every "attack" below runs against the real app and a real (in-memory)
 * database. Only Stripe and the mail server are replaced. The attacks worked
 * before the fixes that came with this file.
 */
const request = require('supertest');
const passport = require('passport');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');
const { generateAccessToken } = require('../src/utils/token');

jest.mock('../src/services/email.service', () => ({
   sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
   sendVerificationEmail: jest.fn().mockResolvedValue(undefined)
}));

jest.mock('../src/services/stripe.service', () => ({
   createCheckoutSession: jest.fn(),
   changeSubscriptionPlan: jest.fn(),
   cancelStripeSubscription: jest.fn(),
   resumeStripeSubscription: jest.fn(),
   createBillingPortal: jest.fn(),
   getSubscription: jest.fn(),
   getCustomerSubscriptions: jest.fn()
}));

const stripeService = require('../src/services/stripe.service');
const Music = require('../src/models/music.model');
const Album = require('../src/models/album.model');
const Playlist = require('../src/models/playlist.model');
const User = require('../src/models/user.model');

let app;

beforeAll(async () => {
   await connect();
   app = require('../src/app');
});

afterEach(async () => {
   await clearDatabase();
   jest.clearAllMocks();
});

afterAll(async () => {
   await closeDatabase();
});

const createSong = (artistId, overrides = {}) =>
   Music.create({
      fileId: 'secret_file_id',
      filePath: '/songs/secret-audio-file.mp3',
      fileSize: 1024,
      title: 'Test Song',
      artist: artistId,
      status: 'active',
      visibility: 'public',
      ...overrides
   });

describe('Google sign-in cannot be prepared by an attacker', () => {
   const EMAIL = 'victim@example.com';
   const PASSWORD = 'attacker-password-1';

   // Runs the real callback that Google sign-in uses.
   const signInWithGoogle = (email) =>
      new Promise((resolve, reject) => {
         passport._strategy('google')._verify(
            'access-token',
            'refresh-token',
            {
               id: 'google-123',
               displayName: 'Victim',
               emails: [{ value: email }],
               photos: [],
               _json: { email_verified: true }
            },
            (err, user) => (err ? reject(err) : resolve(user))
         );
      });

   const login = () =>
      request(app).post('/api/auth/login').send({ email: EMAIL, password: PASSWORD });

   const register = () =>
      request(app)
         .post('/api/auth/register')
         .send({ username: 'victim', email: EMAIL, password: PASSWORD });

   it('drops a password that was set before the email was confirmed', async () => {
      // The attacker registers with the email of somebody else.
      expect((await register()).status).toBe(201);
      expect((await login()).status).toBe(403);

      // Later the real owner of the email signs in with Google.
      const owner = await signInWithGoogle(EMAIL);
      expect(owner.email).toBe(EMAIL);

      // The attacker tries the old password again.
      const res = await login();
      expect(res.status).not.toBe(200);
      expect(res.headers['set-cookie']).toBeUndefined();
   });

   it('ends a session from before the email was confirmed', async () => {
      // Sign-up gives no session any more, but older accounts can have one.
      await register();
      const attacker = await User.findOne({ email: EMAIL });
      const accessToken = generateAccessToken({ userId: attacker._id, role: attacker.role, tokenVersion: attacker.tokenVersion });
      const history = () => request(app).get('/api/music/history').set('Cookie', [`accessToken=${accessToken}`]);
      expect((await history()).status).toBe(200);

      await signInWithGoogle(EMAIL);

      expect((await history()).status).toBe(401);
   });

   it('keeps the password when the email was already confirmed', async () => {
      await register();
      await User.updateOne({ email: EMAIL }, { isEmailVerified: true });

      await signInWithGoogle(EMAIL);

      expect((await login()).status).toBe(200);
   });
});

describe('The address of the audio file stays on the server', () => {
   it.each([
      ['all songs', '/api/music/all-songs'],
      ['search', '/api/music/search/songs?q=Premium'],
      ['trending', '/api/music/trending']
   ])('%s: a visitor does not get the file of a premium song', async (name, url) => {
      const { user: artist } = await createAuthedUser({ role: 'artist' });
      await createSong(artist._id, { title: 'Premium Track', premiumOnly: true });

      const res = await request(app).get(url);

      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).toContain('Premium Track');
      expect(JSON.stringify(res.body)).not.toContain('secret');
   });

   it('artist songs: a free account does not get the file of a premium song', async () => {
      const { user: artist } = await createAuthedUser({ role: 'artist' });
      const { cookie } = await createAuthedUser();
      await createSong(artist._id, { title: 'Premium Track', premiumOnly: true });

      const res = await request(app)
         .get(`/api/music/artist/${artist._id}/songs`)
         .set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).toContain('Premium Track');
      expect(JSON.stringify(res.body)).not.toContain('secret');
   });
});

describe('Private songs and albums stay private', () => {
   it('shows private and unlisted songs of an artist only to that artist', async () => {
      const artist = await createAuthedUser({ role: 'artist' });
      const stranger = await createAuthedUser();
      await createSong(artist.user._id, { title: 'Public Track' });
      await createSong(artist.user._id, { title: 'Private Track', visibility: 'private' });
      await createSong(artist.user._id, { title: 'Unlisted Track', visibility: 'unlisted' });

      const titles = async (cookie) => {
         const res = await request(app)
            .get(`/api/music/artist/${artist.user._id}/songs`)
            .set('Cookie', [cookie]);
         expect(res.status).toBe(200);
         return res.body.songs.map((song) => song.title).sort();
      };

      expect(await titles(stranger.cookie)).toEqual(['Public Track']);
      expect(await titles(artist.cookie)).toEqual(['Private Track', 'Public Track', 'Unlisted Track']);
   });

   it('does not list private albums', async () => {
      const { user: artist } = await createAuthedUser({ role: 'artist' });
      await Album.create({ title: 'Public Album', artist: artist._id });
      await Album.create({ title: 'Private Album', artist: artist._id, visibility: 'private' });

      const res = await request(app).get('/api/music/all-albums');

      expect(res.status).toBe(200);
      expect(res.body.albums.albums.map((album) => album.title)).toEqual(['Public Album']);
      expect(res.body.albums.pagination.totalItems).toBe(1);
   });

   it('opens a private album only for its artist and for an admin', async () => {
      const artist = await createAuthedUser({ role: 'artist' });
      const admin = await createAuthedUser({ role: 'admin' });
      const stranger = await createAuthedUser();
      const album = await Album.create({ title: 'Private Album', artist: artist.user._id, visibility: 'private' });

      const open = (cookie) => {
         const req = request(app).get(`/api/music/albums/${album._id}`);
         return cookie ? req.set('Cookie', [cookie]) : req;
      };

      expect((await open()).status).toBe(404);
      expect((await open(stranger.cookie)).status).toBe(404);
      expect((await open(artist.cookie)).status).toBe(200);
      expect((await open(admin.cookie)).status).toBe(200);
   });

   it('does not open an album that was deleted or switched off', async () => {
      const { user: artist } = await createAuthedUser({ role: 'artist' });
      const deleted = await Album.create({
         title: 'Deleted Album', artist: artist._id, status: 'disabled', isDeleted: true, deletedAt: new Date()
      });
      const disabled = await Album.create({ title: 'Disabled Album', artist: artist._id, status: 'disabled' });

      expect((await request(app).get(`/api/music/albums/${deleted._id}`)).status).toBe(404);
      expect((await request(app).get(`/api/music/albums/${disabled._id}`)).status).toBe(404);
   });

   it('leaves private songs out of a public album for other people', async () => {
      const artist = await createAuthedUser({ role: 'artist' });
      const open = await createSong(artist.user._id, { title: 'Public Track' });
      const hidden = await createSong(artist.user._id, { title: 'Private Track', visibility: 'private' });
      const album = await Album.create({ title: 'Mixed Album', artist: artist.user._id, musics: [open._id, hidden._id] });

      const asGuest = await request(app).get(`/api/music/albums/${album._id}`);
      const asArtist = await request(app).get(`/api/music/albums/${album._id}`).set('Cookie', [artist.cookie]);
      const list = await request(app).get('/api/music/all-albums');

      expect(asGuest.body.album.musics.map((song) => song.title)).toEqual(['Public Track']);
      expect(asArtist.body.album.musics.map((song) => song.title)).toEqual(['Public Track', 'Private Track']);
      expect(JSON.stringify(list.body)).not.toContain('Private Track');
   });

   it('leaves private songs out of a public playlist for other people', async () => {
      const artist = await createAuthedUser({ role: 'artist' });
      const stranger = await createAuthedUser();
      const open = await createSong(artist.user._id, { title: 'Public Track' });
      const hidden = await createSong(artist.user._id, { title: 'Private Track', visibility: 'private' });
      const playlist = await Playlist.create({ title: 'Mixed', user: artist.user._id, songs: [open._id, hidden._id] });

      const titles = async ({ cookie }) => {
         const res = await request(app).get(`/api/playlists/${playlist._id}`).set('Cookie', [cookie]);
         return res.body.playlist.songs.map((song) => song.title);
      };

      expect(await titles(stranger)).toEqual(['Public Track']);
      expect(await titles(artist)).toEqual(['Public Track', 'Private Track']);
   });

   it('gives a private song into the queue, the likes and the history only of its artist', async () => {
      const artist = await createAuthedUser({ role: 'artist' });
      const stranger = await createAuthedUser();
      const { _id: songId } = await createSong(artist.user._id, { title: 'Private Track', visibility: 'private' });

      for (const [path, body] of [
         ['/queue/add', { songId }],
         ['/queue/set', { queue: [songId] }],
         ['/likes/like', { songId }],
         [`/music/play/${songId}`, {}]
      ]) {
         const send = async ({ cookie }) => (await request(app).post(`/api${path}`).set('Cookie', [cookie]).send(body)).status;

         expect({ path, status: await send(stranger) }).toEqual({ path, status: 404 });
         expect({ path, isDone: await send(artist) < 300 }).toEqual({ path, isDone: true });
      }
   });

   it('shows a song that has become private in the history only to its artist', async () => {
      const artist = await createAuthedUser({ role: 'artist' });
      const listener = await createAuthedUser();
      const songs = [
         await createSong(artist.user._id, { title: 'First Track' }),
         await createSong(artist.user._id, { title: 'Second Track' })
      ];
      for (const { cookie } of [artist, listener]) {
         for (const { _id } of songs) await request(app).post(`/api/music/play/${_id}`).set('Cookie', [cookie]).expect(200);
      }
      const titles = async ({ cookie }) => {
         const res = await request(app).get('/api/music/history').set('Cookie', [cookie]).expect(200);
         return res.body.history.map(({ song }) => song.title);
      };

      await Music.updateOne({ _id: songs[1]._id }, { title: 'Secret Track', visibility: 'private' });
      expect(await titles(listener)).toEqual(['First Track']);
      expect(await titles(artist)).toEqual(['Secret Track', 'First Track']);

      await Music.updateOne({ _id: songs[1]._id }, { visibility: 'public' });
      expect(await titles(listener)).toEqual(['Secret Track', 'First Track']);
   });

   it('names a private album in the history only for its artist', async () => {
      const artist = await createAuthedUser({ role: 'artist' });
      const listener = await createAuthedUser();
      const { _id: songId } = await createSong(artist.user._id, { title: 'Public Track' });
      await Album.create({ title: 'Secret Album', artist: artist.user._id, musics: [songId], visibility: 'private' });

      const albumTitle = async ({ cookie }) => {
         await request(app).post(`/api/music/play/${songId}`).set('Cookie', [cookie]).expect(200);
         const res = await request(app).get('/api/music/history').set('Cookie', [cookie]);
         return res.body.history[0].song.albumTitle;
      };

      expect(await albumTitle(listener)).toBeNull();
      expect(await albumTitle(artist)).toBe('Secret Album');
   });
});

describe('Only an approved artist can publish', () => {
   // Behind this door nobody asks for the role again. Without it every account could publish songs for everybody.
   it.each([
      ['a listener', {}, 'Artist only'],
      ['an artist who waits for the answer', { role: 'artist', artistVerification: { status: 'pending', isVerified: false } }, 'Artist not approved'],
      ['an artist who is not verified', { role: 'artist', artistVerification: { status: 'approved', isVerified: false } }, 'Artist not verified']
   ])('refuses %s', async (name, account, message) => {
      const { cookie } = await createAuthedUser(account);

      for (const [method, path] of [['post', '/upload'], ['post', '/album'], ['get', '/my-songs'], ['get', '/my-albums']]) {
         const res = await request(app)[method](`/api/music${path}`).set('Cookie', [cookie]);

         expect([path, res.status, res.body.message]).toEqual([path, 403, message]);
      }
   });
});

describe('Another website cannot act for a signed-in user', () => {
   // The user cancelled the plan. "Resume" would start the payments again.
   const resume = async (headers) => {
      const { cookie } = await createAuthedUser({
         subscription: {
            plan: 'pro',
            billingInterval: 'monthly',
            status: 'active',
            stripeSubscriptionId: 'sub_test_123',
            stripeCustomerId: 'cus_test_123'
         }
      });
      stripeService.getSubscription.mockResolvedValue({
         id: 'sub_test_123', status: 'active', cancel_at_period_end: true
      });
      stripeService.resumeStripeSubscription.mockResolvedValue({
         id: 'sub_test_123', cancel_at_period_end: false
      });

      return request(app)
         .post('/api/payment/subscription/resume')
         .set('Cookie', [cookie])
         .set(headers);
   };

   it.each([
      ['a current browser', { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }],
      ['an older browser', { Origin: 'https://evil.example' }],
      ['a hidden origin', { Origin: 'null' }]
   ])('blocks the request from %s', async (name, headers) => {
      const res = await resume(headers);

      expect(res.status).toBe(403);
      expect(stripeService.resumeStripeSubscription).not.toHaveBeenCalled();
   });

   it.each([
      ['the front end behind its own /api proxy', { Origin: 'https://front-end.example', 'Sec-Fetch-Site': 'same-origin' }],
      ['a front end from ALLOWED_ORIGINS', { Origin: 'http://localhost:5173', 'Sec-Fetch-Site': 'cross-site' }],
      ['a client that is not a browser', {}]
   ])('still accepts %s', async (name, headers) => {
      const res = await resume(headers);

      expect(res.status).toBe(200);
      expect(stripeService.resumeStripeSubscription).toHaveBeenCalledTimes(1);
   });
});

describe('Login does not talk about an account before the password is right', () => {
   it('shows the ban and its reason only after the right password', async () => {
      const bcrypt = require('bcrypt');
      await createAuthedUser({
         email: 'banned@example.com',
         password: await bcrypt.hash('right-password', 4),
         isBanned: true,
         banReason: 'Copyright strikes'
      });
      const login = (password) =>
         request(app).post('/api/auth/login').send({ email: 'banned@example.com', password });

      const guess = await login('wrong-password');
      expect(guess.status).toBe(401);
      expect(JSON.stringify(guess.body)).not.toContain('Copyright strikes');

      const owner = await login('right-password');
      expect(owner.status).toBe(403);
      expect(JSON.stringify(owner.body)).toContain('Copyright strikes');
   });
});
