const request = require('supertest');
const mongoose = require('mongoose');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');

let app;
let Music;
let Queue;

beforeAll(async () => {
   await connect();
   app = require('../src/app');
   Music = require('../src/models/music.model');
   Queue = require('../src/models/queue.model');
});

afterEach(async () => {
   await clearDatabase();
});

afterAll(async () => {
   await closeDatabase();
});

const createSong = async (artistId, overrides = {}) =>
   Music.create({
      fileId: 'file_123',
      filePath: '/uploads/song.mp3',
      title: 'Test Song',
      artist: artistId,
      ...overrides
   });

describe('POST /api/queue/add', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app)
         .post('/api/queue/add')
         .send({ songId: new mongoose.Types.ObjectId().toString() });
      expect(res.status).toBe(401);
   });

   it('rejects a missing/malformed songId', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).post('/api/queue/add').set('Cookie', [cookie]).send({});
      expect(res.status).toBe(400);
   });

   it('returns 404 for a songId that does not exist', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app)
         .post('/api/queue/add')
         .set('Cookie', [cookie])
         .send({ songId: new mongoose.Types.ObjectId().toString() });
      expect(res.status).toBe(404);
   });

   it('creates a queue and adds the song', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);

      const res = await request(app)
         .post('/api/queue/add')
         .set('Cookie', [cookie])
         .send({ songId: song._id.toString() });

      expect(res.status).toBe(200);
      expect(res.body.queue).toHaveLength(1);
   });

   it('does not duplicate a song already in the queue', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);

      await request(app).post('/api/queue/add').set('Cookie', [cookie]).send({ songId: song._id.toString() });
      const res = await request(app)
         .post('/api/queue/add')
         .set('Cookie', [cookie])
         .send({ songId: song._id.toString() });

      expect(res.status).toBe(200);
      expect(res.body.queue).toHaveLength(1);
   });
});

describe('POST /api/queue/shuffle', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app).post('/api/queue/shuffle').send({ shuffle: true });
      expect(res.status).toBe(401);
   });

   it('rejects a non-boolean shuffle value', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).post('/api/queue/shuffle').set('Cookie', [cookie]).send({});
      expect(res.status).toBe(400);
   });

   it('returns 404 when the user has no queue yet', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).post('/api/queue/shuffle').set('Cookie', [cookie]).send({ shuffle: true });
      expect(res.status).toBe(404);
   });

   it('toggles shuffle on an existing queue', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);
      await Queue.create({ user: user._id, queue: [song._id] });

      const res = await request(app).post('/api/queue/shuffle').set('Cookie', [cookie]).send({ shuffle: true });

      expect(res.status).toBe(200);
      expect(res.body.isShuffle).toBe(true);
   });
});

describe('POST /api/queue/repeat', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app).post('/api/queue/repeat').send({ repeatMode: 'all' });
      expect(res.status).toBe(401);
   });

   it('rejects an invalid repeatMode', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app)
         .post('/api/queue/repeat')
         .set('Cookie', [cookie])
         .send({ repeatMode: 'sometimes' });
      expect(res.status).toBe(400);
   });

   it('returns 404 when the user has no queue yet', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).post('/api/queue/repeat').set('Cookie', [cookie]).send({ repeatMode: 'all' });
      expect(res.status).toBe(404);
   });

   it('sets the repeat mode on an existing queue', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);
      await Queue.create({ user: user._id, queue: [song._id] });

      const res = await request(app)
         .post('/api/queue/repeat')
         .set('Cookie', [cookie])
         .send({ repeatMode: 'all' });

      expect(res.status).toBe(200);
      expect(res.body.repeatMode).toBe('all');
   });
});

describe('GET /api/queue/current', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app).get('/api/queue/current');
      expect(res.status).toBe(401);
   });

   it('returns an empty current queue when the queue is empty or missing', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).get('/api/queue/current').set('Cookie', [cookie]);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ currentIndex: 0, song: null });
   });

   it('returns the song at currentIndex', async () => {
      const { cookie, user } = await createAuthedUser();
      const songA = await createSong(user._id, { title: 'A' });
      const songB = await createSong(user._id, { title: 'B', playCount: 32 });
      await Queue.create({ user: user._id, queue: [songA._id, songB._id], currentIndex: 1 });

      const res = await request(app).get('/api/queue/current').set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.currentIndex).toBe(1);
      expect(res.body.song.title).toBe('B');
      expect(res.body.song.playCount).toBe(32);
   });
});

describe('POST /api/queue/next', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app).post('/api/queue/next');
      expect(res.status).toBe(401);
   });

   it('returns 404 when the queue is empty', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).post('/api/queue/next').set('Cookie', [cookie]);
      expect(res.status).toBe(404);
   });

   it('advances currentIndex by one', async () => {
      const { cookie, user } = await createAuthedUser();
      const songA = await createSong(user._id, { title: 'A' });
      const songB = await createSong(user._id, { title: 'B' });
      await Queue.create({ user: user._id, queue: [songA._id, songB._id], currentIndex: 0 });

      const res = await request(app).post('/api/queue/next').set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.currentIndex).toBe(1);
   });

   it('wraps to the start when repeatMode is "all" and at the last song', async () => {
      const { cookie, user } = await createAuthedUser();
      const songA = await createSong(user._id, { title: 'A' });
      const songB = await createSong(user._id, { title: 'B' });
      await Queue.create({
         user: user._id,
         queue: [songA._id, songB._id],
         currentIndex: 1,
         repeatMode: 'all'
      });

      const res = await request(app).post('/api/queue/next').set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.currentIndex).toBe(0);
   });

   it('stays on the same index when repeatMode is "one"', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);
      await Queue.create({ user: user._id, queue: [song._id], currentIndex: 0, repeatMode: 'one' });

      const res = await request(app).post('/api/queue/next').set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.currentIndex).toBe(0);
      expect(res.body.message).toMatch(/repeating/i);
   });
});

describe('POST /api/queue/prev', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app).post('/api/queue/prev');
      expect(res.status).toBe(401);
   });

   it('returns 404 when the queue is empty', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).post('/api/queue/prev').set('Cookie', [cookie]);
      expect(res.status).toBe(404);
   });

   it('moves currentIndex back by one', async () => {
      const { cookie, user } = await createAuthedUser();
      const songA = await createSong(user._id, { title: 'A' });
      const songB = await createSong(user._id, { title: 'B' });
      await Queue.create({ user: user._id, queue: [songA._id, songB._id], currentIndex: 1 });

      const res = await request(app).post('/api/queue/prev').set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.currentIndex).toBe(0);
   });

   it('does not go below index 0', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);
      await Queue.create({ user: user._id, queue: [song._id], currentIndex: 0 });

      const res = await request(app).post('/api/queue/prev').set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.currentIndex).toBe(0);
   });
});

describe('GET /api/queue/all', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app).get('/api/queue/all');
      expect(res.status).toBe(401);
   });

   it('returns an empty list when the queue is empty', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).get('/api/queue/all').set('Cookie', [cookie]);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ queue: [] });
   });

   it('returns all songs in the queue', async () => {
      const { cookie, user } = await createAuthedUser();
      const songA = await createSong(user._id, { title: 'A' });
      const songB = await createSong(user._id, { title: 'B' });
      await Queue.create({ user: user._id, queue: [songA._id, songB._id] });

      const res = await request(app).get('/api/queue/all').set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.queue).toHaveLength(2);
   });
});

describe('POST /api/queue/set', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app).post('/api/queue/set').send({ queue: [] });
      expect(res.status).toBe(401);
   });

   it('rejects a missing or invalid queue', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).post('/api/queue/set').set('Cookie', [cookie]).send({ queue: 'not-an-array' });
      expect(res.status).toBe(400);
   });

   it('rejects invalid song IDs in the queue', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app)
         .post('/api/queue/set')
         .set('Cookie', [cookie])
         .send({ queue: [new mongoose.Types.ObjectId().toString(), 'invalid-id'] });
      expect(res.status).toBe(400);
   });

   it('sets a new queue and currentIndex', async () => {
      const { cookie, user } = await createAuthedUser();
      const songA = await createSong(user._id, { title: 'A' });
      const songB = await createSong(user._id, { title: 'B' });

      const res = await request(app)
         .post('/api/queue/set')
         .set('Cookie', [cookie])
         .send({ queue: [songA._id.toString(), songB._id.toString()], currentIndex: 1 });

      expect(res.status).toBe(200);
      expect(res.body.queue).toHaveLength(2);
      expect(res.body.currentIndex).toBe(1);
   });

   it('takes one of two lists that two devices send at the same moment, and the whole one', async () => {
      const { cookie, user } = await createAuthedUser();
      const ids = (await Promise.all(['A', 'B', 'C', 'D'].map((title) => createSong(user._id, { title })))).map(({ _id }) => _id.toString());
      const save = (queue, currentIndex) => request(app).post('/api/queue/set').set('Cookie', [cookie]).send({ queue, currentIndex });
      await save(ids, 3);
      expect(await Queue.findOne({ user: user._id }).lean()).toMatchObject({ currentIndex: 3, isShuffle: false, repeatMode: 'off' });
      await request(app).post('/api/queue/repeat').set('Cookie', [cookie]).send({ repeatMode: 'all' });

      for (let round = 0; round < 3; round += 1) {
         const answers = await Promise.all([save([ids[0], ids[1]], 1), save([ids[2], ids[3], ids[0]], 2)]);

         expect(answers.map(({ status }) => status)).toEqual([200, 200]);
         const { queue, currentIndex, repeatMode } = await Queue.findOne({ user: user._id }).lean();
         expect([[ids[0], ids[1], 1], [ids[2], ids[3], ids[0], 2]]).toContainEqual([...queue.map(String), currentIndex]);
         expect(repeatMode).toBe('all');
      }
      expect(await Queue.countDocuments({ user: user._id })).toBe(1);
   });
});

describe('a song that has become private', () => {
   let user;
   let cookie;
   let songs; // A, B, C and D of somebody else

   const send = (method, path, body) => request(app)[method](`/api/queue${path}`).set('Cookie', [cookie]).send(body);
   const idsOf = (list) => list.map(({ _id }) => String(_id));
   const titlesOf = (list) => list.map(({ title }) => title);
   const saveQueue = (fields) => Queue.create({ user: user._id, queue: idsOf(songs), ...fields });
   const savedTitles = async () => titlesOf((await Queue.findOne({ user: user._id }).populate('queue')).queue);
   const makePrivate = (...titles) => Music.updateMany({ title: { $in: titles } }, { visibility: 'private' });
   const playing = async () => (await send('get', '/current')).body;

   beforeEach(async () => {
      ({ user, cookie } = await createAuthedUser());
      const { user: artist } = await createAuthedUser({ role: 'artist' });
      songs = [];
      for (const title of ['A', 'B', 'C', 'D']) songs.push(await createSong(artist._id, { title }));
   });

   it.each([
      ['the same song plays', ['A'], 2, 1, 'C'],
      ['the next one plays when the song itself is gone', ['B'], 1, 1, 'C'],
      ['the last one plays when nothing comes after it', ['C', 'D'], 3, 1, 'B']
   ])('is left out of a new queue: %s', async (name, hidden, sentIndex, currentIndex, current) => {
      await makePrivate(...hidden);
      const left = ['A', 'B', 'C', 'D'].filter((title) => !hidden.includes(title));

      const res = await send('post', '/set', { queue: idsOf(songs), currentIndex: sentIndex });

      expect(res.status).toBe(200);
      expect(titlesOf(res.body.queue)).toEqual(left);
      expect(res.body.currentIndex).toBe(currentIndex);
      expect(await savedTitles()).toEqual(left);
      expect(await playing()).toMatchObject({ currentIndex, song: { title: current } });
   });

   it('stays in the queue of its own artist', async () => {
      const own = await createSong(user._id, { title: 'Mine', visibility: 'private' });

      const res = await send('post', '/set', { queue: [String(own._id)] });

      expect(titlesOf(res.body.queue)).toEqual(['Mine']);
      expect(titlesOf((await send('get', '/all')).body.queue)).toEqual(['Mine']);
   });

   it('is no excuse for an ID that does not exist, or for a queue without any song', async () => {
      const [a, b] = idsOf(songs);
      await makePrivate('B');

      for (const queue of [
         [a, String(new mongoose.Types.ObjectId())],
         [b],
         [a, a],
         [a, a.toUpperCase()]
      ]) {
         const res = await send('post', '/set', { queue });
         expect(res.status).toBe(404);
         expect(res.body.message).toBe('One or more songs were not found');
      }
      expect(await Queue.countDocuments({})).toBe(0);
   });

   it('is not shown in a saved queue, and is back when it is public again', async () => {
      await saveQueue({ currentIndex: 2 });
      await makePrivate('A');

      expect(titlesOf((await send('get', '/all')).body.queue)).toEqual(['B', 'C', 'D']);
      expect(await playing()).toMatchObject({ currentIndex: 1, song: { title: 'C' } });
      const added = await send('post', '/add', { songId: idsOf(songs)[1] });
      expect(titlesOf(added.body.queue)).toEqual(['B', 'C', 'D']);

      await Music.updateMany({}, { visibility: 'public' });
      expect(titlesOf((await send('get', '/all')).body.queue)).toEqual(['A', 'B', 'C', 'D']);
      expect(await playing()).toMatchObject({ currentIndex: 2, song: { title: 'C' } });
   });

   it('is passed over by next and previous, and nothing is lost', async () => {
      await saveQueue({ currentIndex: 0 });
      await makePrivate('B', 'C');

      expect((await send('post', '/next')).body.currentIndex).toBe(1);
      expect(await playing()).toMatchObject({ currentIndex: 1, song: { title: 'D' } });
      expect((await send('post', '/prev')).body.currentIndex).toBe(0);
      expect(await playing()).toMatchObject({ currentIndex: 0, song: { title: 'A' } });
      expect(await savedTitles()).toEqual(['A', 'B', 'C', 'D']);
   });

   it('does not shift next and previous when it stands in front', async () => {
      await saveQueue({ currentIndex: 3 });
      await makePrivate('A');

      expect((await send('post', '/prev')).body.currentIndex).toBe(1);
      expect(await playing()).toMatchObject({ currentIndex: 1, song: { title: 'C' } });
      expect((await send('post', '/next')).body.currentIndex).toBe(2);
      expect(await playing()).toMatchObject({ currentIndex: 2, song: { title: 'D' } });
   });

   it('does not hold up next and previous when it was the current song', async () => {
      await saveQueue({ currentIndex: 1 });
      await makePrivate('B');
      expect(await playing()).toMatchObject({ currentIndex: 1, song: { title: 'C' } });

      expect((await send('post', '/next')).body.currentIndex).toBe(2);
      expect(await playing()).toMatchObject({ song: { title: 'D' } });

      await Queue.updateOne({}, { currentIndex: 1, repeatMode: 'one' });
      expect((await send('post', '/next')).body).toMatchObject({ currentIndex: 1, message: 'Repeating current song' });
      expect((await send('post', '/prev')).body.currentIndex).toBe(1);

      await Queue.updateOne({}, { currentIndex: 1, repeatMode: 'off' });
      expect((await send('post', '/prev')).body.currentIndex).toBe(0);
      expect(await playing()).toMatchObject({ song: { title: 'A' } });
   });

   it('never comes up in a shuffle, also when only one song is left', async () => {
      await saveQueue({ currentIndex: 0, isShuffle: true });
      await makePrivate('B', 'D');

      for (const title of ['C', 'A', 'C', 'A']) {
         await send('post', '/next');
         expect((await playing()).song.title).toBe(title);
      }

      await makePrivate('C');
      expect((await send('post', '/next')).body.currentIndex).toBe(0);
   });

   it('leaves an empty queue when all songs are private', async () => {
      await saveQueue({ currentIndex: 1 });
      await makePrivate('A', 'B', 'C', 'D');

      expect((await send('get', '/all')).body).toEqual({ queue: [] });
      expect(await playing()).toEqual({ currentIndex: 0, song: null });
      for (const path of ['/next', '/prev']) {
         const res = await send('post', path);
         expect(res.status).toBe(404);
         expect(res.body.message).toBe('Queue is empty');
      }
   });
});

describe('DELETE /api/queue/clear', () => {
   it('rejects unauthenticated requests', async () => {
      const res = await request(app).delete('/api/queue/clear');
      expect(res.status).toBe(401);
   });

   it('returns 404 when the user has no queue yet', async () => {
      const { cookie } = await createAuthedUser();
      const res = await request(app).delete('/api/queue/clear').set('Cookie', [cookie]);
      expect(res.status).toBe(404);
   });

   it('clears an existing queue back to defaults', async () => {
      const { cookie, user } = await createAuthedUser();
      const song = await createSong(user._id);
      await Queue.create({
         user: user._id,
         queue: [song._id],
         currentIndex: 0,
         isShuffle: true,
         repeatMode: 'all'
      });

      const res = await request(app).delete('/api/queue/clear').set('Cookie', [cookie]);
      expect(res.status).toBe(200);

      const stored = await Queue.findOne({ user: user._id });
      expect(stored.queue).toHaveLength(0);
      expect(stored.isShuffle).toBe(false);
      expect(stored.repeatMode).toBe('off');
   });
});
