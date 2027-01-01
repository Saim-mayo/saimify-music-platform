const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');
const Music = require('../src/models/music.model');
const User = require('../src/models/user.model');
const { addYoutubeSongs } = require('../src/scripts/addYoutubeSongs');
const { MUSIC_GENRES } = require('../src/constants/musicGenres');
const list = require('../demo/youtube.json');

jest.mock('../src/services/storage.service', () => ({
   getSignedFileUrl: jest.fn((filePath) => `https://cdn.test${filePath}`)
}));

let app;

beforeAll(async () => {
   await connect();
   await Music.init();
   app = require('../src/app');
});
afterEach(clearDatabase);
afterAll(closeDatabase);

const lookUp = async (youtubeId) => ({ title: `Title of ${youtubeId}` });
const quiet = () => {};
const two = list.slice(0, 2);

const addSongs = (options = {}) => addYoutubeSongs({ songs: two, write: true, lookUp, log: quiet, ...options });

const videoSong = async (fields = {}) => {
   const { user } = await createAuthedUser({ role: 'artist' });
   return Music.create({ source: 'youtube', youtubeId: 'abcdefghijk', title: 'A video', artist: user._id, status: 'active', ...fields });
};

const upload = (artist, fields) => Music.create({ artist, fileId: 'f', filePath: '/f.mp3', status: 'active', ...fields });

describe('the list of videos', () => {
   test('every entry has a valid id once, a singer and a genre the app knows', () => {
      for (const song of list) {
         expect(song.youtubeId).toMatch(/^[A-Za-z0-9_-]{11}$/);
         expect(song.artistName).toBeTruthy();
         expect(MUSIC_GENRES).toContain(song.genre);
      }
      const ids = list.flatMap((song) => [song.youtubeId, song.was]).filter(Boolean);
      expect(new Set(ids).size).toBe(ids.length);
   });
});

describe('a YouTube song', () => {
   test('can never cost money or be downloaded, whatever is asked', async () => {
      const song = await videoSong({ premiumOnly: true, allowDownload: true });
      expect(song.premiumOnly).toBe(false);
      expect(song.allowDownload).toBe(false);

      song.premiumOnly = true;
      await song.save();
      expect(song.premiumOnly).toBe(false);
   });

   test('needs no file, an upload still does', async () => {
      await expect(videoSong()).resolves.toBeTruthy();
      await expect(Music.create({ title: 'No file', artist: (await createAuthedUser()).user._id }))
         .rejects.toThrow(/fileId|filePath/);
   });

   test.each(['stream', 'can-stream', 'download'])('is refused by /%s and does not count for the day', async (route) => {
      const song = await videoSong();
      const { cookie, user } = await createAuthedUser({
         subscription: { plan: 'free', status: 'active' }
      });

      const res = await request(app).get(`/api/music/${route}/${song._id}`).set('Cookie', cookie);

      // Download is refused for the plan before the song is looked at.
      expect([400, 403]).toContain(res.status);
      expect(res.headers.location).toBeUndefined();
      expect(res.body.url).toBeUndefined();
      const after = await User.findById(user._id);
      expect(after.dailyUsage?.plays || 0).toBe(0);
   });

   test('counts its plays', async () => {
      const song = await videoSong();
      const { cookie } = await createAuthedUser();

      await request(app).post(`/api/music/play/${song._id}`).set('Cookie', cookie).expect(200);

      expect((await Music.findById(song._id)).playCount).toBe(1);
   });

   test('keeps its video id and singer in the queue', async () => {
      const song = await videoSong({ artistName: 'A singer' });
      const { cookie } = await createAuthedUser();

      const res = await request(app).post('/api/queue/set').set('Cookie', cookie)
         .send({ queue: [String(song._id)], currentIndex: 0 });
      expect(res.status).toBe(200);
      const full = await request(app).get('/api/queue/all').set('Cookie', cookie);

      expect(full.body.queue[0]).toMatchObject({ source: 'youtube', youtubeId: 'abcdefghijk', artistName: 'A singer' });
   });

   test.each([
      ['youtube', ['A video']],
      ['upload', ['Old upload', 'Upload']],
      ['anything', ['A video', 'Old upload', 'Upload']]
   ])('has its own list: source=%s', async (source, titles) => {
      const { artist } = await videoSong();
      await upload(artist, { title: 'Upload' });
      const old = await upload(artist, { title: 'Old upload' });
      await Music.collection.updateOne({ _id: old._id }, { $unset: { source: 1 } });

      const res = await request(app).get(`/api/music/all-songs?source=${source}`).expect(200);

      expect(res.body.songs.songs.map(({ title }) => title).sort()).toEqual(titles);
      expect(res.body.songs.pagination.totalItems).toBe(titles.length);
   });

   test('stands in a list with all that Home sorts by and the player shows, and nothing about files', async () => {
      const coverUrl = 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg';
      const { artist } = await videoSong({ artistName: 'A singer', genre: 'Pop', playCount: 3, coverUrl });
      await upload(artist, { title: 'Upload', genre: 'Pop' });

      const all = await request(app).get('/api/music/all-songs').expect(200);
      const found = await request(app).get('/api/music/search/songs').query({ q: 'Pop', genre: 'Pop' }).expect(200);

      for (const songs of [all.body.songs.songs, found.body.results]) {
         expect(songs).toHaveLength(2);
         expect(songs.find(({ source }) => source === 'youtube')).toMatchObject({
            title: 'A video', youtubeId: 'abcdefghijk', artistName: 'A singer', genre: 'Pop', playCount: 3, coverUrl,
            premiumOnly: false, allowDownload: false, createdAt: expect.any(String), artist: { username: expect.any(String) }
         });
         for (const song of songs) for (const field of ['fileId', 'filePath', 'fileUrl']) expect(song).not.toHaveProperty(field);
      }
   });
});

describe('the search', () => {
   const search = async (query) => {
      const res = await request(app).get('/api/music/search/songs').query(query).expect(200);
      return res.body.results.map(({ title }) => title);
   };

   test.each([
      ['the singer', 'atif', ['Tajdar-e-Haram']],
      ['the title and the singer, in any order', '  haram   ATIF ', ['Tajdar-e-Haram']],
      ['a title that is written with other signs', 'tajdar e haram', ['Tajdar-e-Haram']],
      ['a word that stands in two songs', 'tajdar', ['Tajdar-e-Haram', 'Tajdar (upload)']],
      ['one word that fits and one that does not', 'atif pasoori', []],
      ['a sign that means "anything" in a pattern', '.*', []],
      ['more words than it looks at', 'a t i f h r m atif nothing', ['Tajdar-e-Haram']]
   ])('looks for %s', async (name, q, titles) => {
      const { artist } = await videoSong({ title: 'Tajdar-e-Haram', artistName: 'Atif Aslam' });
      await upload(artist, { title: 'Tajdar (upload)', playCount: 900 });

      expect(await search({ q })).toEqual(titles);
   });

   test('shows every song of a kind, and the first fifty that fit to words', async () => {
      const { user } = await createAuthedUser({ role: 'artist' });
      await Music.insertMany(Array.from({ length: 60 }, (_, i) => ({ artist: user._id, fileId: 'f', filePath: '/f.mp3', status: 'active', title: `Song ${i}`, genre: 'Pop' })));

      expect(await search({ q: 'Pop', genre: 'Pop' })).toHaveLength(60);
      expect(await search({ q: 'song' })).toHaveLength(50);
   });

   test('gives all songs of a kind, first the known ones and of these the most played one', async () => {
      const { artist } = await videoSong({ title: 'Known', genre: 'Pop', playCount: 1 });
      await videoSong({ title: 'Known and loved', genre: 'Pop', playCount: 5, youtubeId: 'bbbbbbbbbbb' });
      await videoSong({ title: 'Another kind', genre: 'Rock', youtubeId: 'ccccccccccc' });
      await upload(artist, { title: 'Upload', genre: 'Pop', playCount: 900 });

      expect(await search({ q: 'pop', genre: 'Pop' })).toEqual(['Known and loved', 'Known', 'Upload']);
      expect(await search({ q: 'loved', genre: 'Pop' })).toEqual(['Known and loved']);
   });
});

describe('adding the songs', () => {
   test('writes nothing when it is not told to', async () => {
      await addSongs({ write: false });

      expect(await Music.countDocuments()).toBe(0);
      expect(await User.countDocuments()).toBe(0);
   });

   test('run twice gives each video once, under one account', async () => {
      await addSongs();
      const again = await addSongs();

      expect(again).toMatchObject({ added: 0, updated: 2 });
      expect(await Music.countDocuments()).toBe(2);
      expect(await User.countDocuments({ username: 'saimify_charts' })).toBe(1);
      const song = await Music.findOne({ youtubeId: two[0].youtubeId });
      expect(song.coverUrl).toBe(`https://i.ytimg.com/vi/${two[0].youtubeId}/mqdefault.jpg`);
   });

   test('gives a song its new video, and it stays the same song', async () => {
      await addSongs();
      const before = await Music.findOneAndUpdate({ youtubeId: two[0].youtubeId }, { playCount: 7 });

      const result = await addSongs({ songs: [{ ...two[0], youtubeId: 'newer_video', was: two[0].youtubeId }, two[1]] });

      expect(result).toMatchObject({ added: 0, updated: 2 });
      expect(await Music.countDocuments()).toBe(2);
      expect(await Music.findById(before._id)).toMatchObject({
         youtubeId: 'newer_video',
         title: 'Title of newer_video',
         coverUrl: 'https://i.ytimg.com/vi/newer_video/mqdefault.jpg',
         playCount: 7
      });
   });

   test('the app shows the songs in the order of the list, also after a new order', async () => {
      const songs = Array.from({ length: 25 }, (_, i) => ({ youtubeId: `video_${String(i).padStart(5, '0')}`, artistName: 'Singer', genre: 'Pop' }));
      const shown = async () => {
         const res = await request(app).get('/api/music/all-songs?source=youtube&limit=100').expect(200);
         return res.body.songs.songs.map(({ youtubeId }) => youtubeId);
      };
      const idsOf = (list) => list.map(({ youtubeId }) => youtubeId);

      await addSongs({ songs });
      expect(await shown()).toEqual(idsOf(songs));
      const turned = songs.toReversed();
      await addSongs({ songs: turned });
      expect(await shown()).toEqual(idsOf(turned));
   });

   test('leaves out a video that YouTube does not give to other sites', async () => {
      const result = await addSongs({ lookUp: async (id) => (id === two[0].youtubeId ? null : { title: 'Fine' }) });

      expect(result).toMatchObject({ added: 1, skipped: [two[0].youtubeId] });
   });

   test('says when YouTube did not answer at all', async () => {
      const lines = [];
      await addSongs({ lookUp: async () => { throw new Error('timeout'); }, log: (line) => lines.push(line) });

      expect(lines[0]).toMatch(/no answer from YouTube \(timeout\)/);
      expect(await Music.countDocuments()).toBe(0);
   });

   test.each([
      [429, 'no answer from YouTube (status 429), run the script again'],
      [503, 'no answer from YouTube (status 503), run the script again'],
      [401, 'YouTube does not give it to other sites']
   ])('knows a busy YouTube from a video that is closed: %s', async (status, reason) => {
      const ask = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status });
      const lines = [];

      await addSongs({ songs: [two[0]], lookUp: undefined, log: (line) => lines.push(line) });
      ask.mockRestore();

      expect(lines).toEqual([`SKIPPED ${two[0].youtubeId}: ${reason}`]);
   });

   test('a known song keeps its place in the list when YouTube does not answer for it', async () => {
      const songs = Array.from({ length: 4 }, (_, i) => ({ youtubeId: `video_0000${i}`, artistName: 'Singer', genre: 'Pop' }));
      await addSongs({ songs });
      const newer = [{ ...songs[0], youtubeId: 'newer_video', was: songs[0].youtubeId }, ...songs.slice(1)];

      const isBusy = (id) => id === 'newer_video' || id === songs[2].youtubeId;
      await addSongs({ songs: newer, lookUp: async (id) => { if (isBusy(id)) throw new Error('busy'); return lookUp(id); } });

      const res = await request(app).get('/api/music/all-songs?source=youtube').expect(200);
      expect(res.body.songs.songs.map(({ youtubeId }) => youtubeId)).toEqual(songs.map(({ youtubeId }) => youtubeId));
   });

   test('a song whose video was closed goes behind the others, but not when its older upload still plays', async () => {
      const songs = Array.from({ length: 4 }, (_, i) => ({ youtubeId: `video_0000${i}`, artistName: 'Singer', genre: 'Pop' }));
      await addSongs({ songs });
      const newer = songs.map((song, i) => (i === 1 ? { ...song, youtubeId: 'newer_video', was: song.youtubeId } : song));

      const isClosed = (id) => id === songs[0].youtubeId || id === 'newer_video';
      await addSongs({ songs: newer, lookUp: async (id) => (isClosed(id) ? null : lookUp(id)) });

      const res = await request(app).get('/api/music/all-songs?source=youtube').expect(200);
      expect(res.body.songs.songs.map(({ youtubeId }) => youtubeId)).toEqual([1, 2, 3, 0].map((i) => songs[i].youtubeId));
   });

   test('does not bring back a song an admin removed', async () => {
      await addSongs();
      await Music.updateOne({ youtubeId: two[0].youtubeId }, { isDeleted: true, deletedAt: new Date(), status: 'disabled' });

      await addSongs();

      const song = await Music.findOne({ youtubeId: two[0].youtubeId });
      expect(song).toMatchObject({ isDeleted: true, status: 'disabled' });
   });

   test('the database refuses the same video twice', async () => {
      await videoSong();
      await expect(videoSong()).rejects.toThrow(/duplicate key/);
   });
});
