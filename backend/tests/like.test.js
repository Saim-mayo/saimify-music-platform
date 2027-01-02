const request = require('supertest');
const mongoose = require('mongoose');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');

let app;
let Music;
let Like;

beforeAll(async () => {
   await connect();
   app = require('../src/app');
   Music = require('../src/models/music.model');
   Like = require('../src/models/like.model');
});

afterEach(async () => {
   await clearDatabase();
});

afterAll(async () => {
   await closeDatabase();
});

// Songs need an `artist` (User ref); reuse the authed user for that so we
// don't have to create a second throwaway user per test.
const createSong = async (artistId, overrides = {}) =>
   Music.create({
      fileId: 'file_123',
      filePath: '/uploads/song.mp3',
      title: 'Test Song',
      artist: artistId,
      ...overrides
   });

describe('POST /api/likes/like', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app)
         .post('/api/likes/like')
         .send({ songId: new mongoose.Types.ObjectId().toString() });

      expect(res.status).toBe(401);
   });

   it('rejects a malformed songId', async () => {
      const { cookie } = await createAuthedUser();

      const res = await request(app)
         .post('/api/likes/like')
         .set('Cookie', [cookie])
         .send({ songId: 'not-a-valid-id' });

      expect(res.status).toBe(400);
   });

   it('returns 404 for a songId that does not exist', async () => {
      const { cookie } = await createAuthedUser();

      const res = await request(app)
         .post('/api/likes/like')
         .set('Cookie', [cookie])
         .send({ songId: new mongoose.Types.ObjectId().toString() });

      expect(res.status).toBe(404);
   });

   it('likes a song and persists it', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);

      const res = await request(app)
         .post('/api/likes/like')
         .set('Cookie', [cookie])
         .send({ songId: song._id.toString() });

      expect(res.status).toBe(201);
      expect(res.body.like).toBeDefined();

      const stored = await Like.findOne({ user: user._id, song: song._id });
      expect(stored).toBeTruthy();
   });

   it('rejects liking the same song twice', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);

      await request(app).post('/api/likes/like').set('Cookie', [cookie]).send({ songId: song._id.toString() });
      const res = await request(app)
         .post('/api/likes/like')
         .set('Cookie', [cookie])
         .send({ songId: song._id.toString() });

      expect(res.status).toBe(409);
   });
});

describe('POST /api/likes/unlike', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app)
         .post('/api/likes/unlike')
         .send({ songId: new mongoose.Types.ObjectId().toString() });

      expect(res.status).toBe(401);
   });

   it('returns 404 for a songId that does not exist', async () => {
      const { cookie } = await createAuthedUser();

      const res = await request(app)
         .post('/api/likes/unlike')
         .set('Cookie', [cookie])
         .send({ songId: new mongoose.Types.ObjectId().toString() });

      expect(res.status).toBe(404);
   });

   it('rejects unliking a song that was never liked', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);

      const res = await request(app)
         .post('/api/likes/unlike')
         .set('Cookie', [cookie])
         .send({ songId: song._id.toString() });

      expect(res.status).toBe(409);
   });

   it('unlikes a previously liked song', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);

      await request(app).post('/api/likes/like').set('Cookie', [cookie]).send({ songId: song._id.toString() });

      const res = await request(app)
         .post('/api/likes/unlike')
         .set('Cookie', [cookie])
         .send({ songId: song._id.toString() });

      expect(res.status).toBe(200);

      const stored = await Like.findOne({ user: user._id, song: song._id });
      expect(stored).toBeNull();
   });
});

describe('GET /api/likes/user', () => {
   it('leaves out a song that has become private, until it is public again', async () => {
      const { user: artist } = await createAuthedUser({ role: 'artist' });
      const { cookie, user } = await createAuthedUser();
      const hidden = await createSong(artist._id, { title: 'Hidden', visibility: 'private' });
      const own = await createSong(user._id, { title: 'Own', visibility: 'private' });
      const open = await createSong(artist._id, { title: 'Open' });
      await Like.insertMany([hidden, own, open].map((song) => ({ user: user._id, song: song._id })));

      const titles = async () => {
         const res = await request(app).get('/api/likes/user').set('Cookie', [cookie]);
         return res.body.songs.map(({ title }) => title);
      };

      expect(await titles()).toEqual(['Own', 'Open']);
      await Music.updateOne({ _id: hidden._id }, { visibility: 'public' });
      expect(await titles()).toEqual(['Hidden', 'Own', 'Open']);
   });

   // Two indexes fit this question, and MongoDB may take the one that is sorted by song.
   it('sends the oldest like first, whatever index the database takes', async () => {
      const { cookie, user } = await createAuthedUser();
      const [a, b, c] = [await createSong(user._id, { title: 'A' }), await createSong(user._id, { title: 'B' }), await createSong(user._id, { title: 'C' })];
      await Like.createIndexes();
      await Like.collection.dropIndex('user_1');
      for (const song of [c, a, b]) await Like.create({ user: user._id, song: song._id });

      const res = await request(app).get('/api/likes/user').set('Cookie', [cookie]);
      await Like.createIndexes();

      expect(res.body.songs.map(({ title }) => title)).toEqual(['C', 'A', 'B']);
   });
});

describe('GET /api/likes/likes/:songId', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app).get(
         `/api/likes/likes/${new mongoose.Types.ObjectId().toString()}`
      );

      expect(res.status).toBe(401);
   });

   it('rejects a malformed songId', async () => {
      const { cookie } = await createAuthedUser();

      const res = await request(app)
         .get('/api/likes/likes/not-a-valid-id')
         .set('Cookie', [cookie]);

      expect(res.status).toBe(400);
   });

   it('returns 404 for a songId that does not exist', async () => {
      const { cookie } = await createAuthedUser();

      const res = await request(app)
         .get(`/api/likes/likes/${new mongoose.Types.ObjectId().toString()}`)
         .set('Cookie', [cookie]);

      expect(res.status).toBe(404);
   });

   it('reports zero likes for a song nobody has liked', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);

      const res = await request(app)
         .get(`/api/likes/likes/${song._id.toString()}`)
         .set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.totalLikes).toBe(0);
      expect(res.body.hasLikes).toBe(false);
   });

   it('reflects an accurate like count', async () => {
      const { cookie: cookieA, user: userA } = await createAuthedUser();
      const { cookie: cookieB } = await createAuthedUser();
      const song = await createSong(userA._id);

      await request(app).post('/api/likes/like').set('Cookie', [cookieA]).send({ songId: song._id.toString() });
      await request(app).post('/api/likes/like').set('Cookie', [cookieB]).send({ songId: song._id.toString() });

      const res = await request(app)
         .get(`/api/likes/likes/${song._id.toString()}`)
         .set('Cookie', [cookieA]);

      expect(res.status).toBe(200);
      expect(res.body.totalLikes).toBe(2);
      expect(res.body.hasLikes).toBe(true);
   });
});
