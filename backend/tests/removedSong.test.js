const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');
const Album = require('../src/models/album.model');
const Music = require('../src/models/music.model');
const Playlist = require('../src/models/playlist.model');

jest.mock('../src/services/storage.service', () => ({
   getSignedFileUrl: jest.fn((filePath) => `https://cdn.test${filePath}`)
}));

let app;

beforeAll(async () => {
   await connect();
   app = require('../src/app');
});
afterEach(clearDatabase);
afterAll(closeDatabase);

const TITLES = ['First', 'Second', 'Third'];

// A tap on a removed song says "Song not found", and in a playlist or a queue the music would end there.
test('a removed song leaves the history, the likes, the playlists and the queue of everybody', async () => {
   const { user: artist, cookie: artistCookie } = await createAuthedUser({ role: 'artist' });
   const { user, cookie } = await createAuthedUser();
   const send = async (method, path, body, as = cookie) => {
      const res = await request(app)[method](`/api${path}`).set('Cookie', [as]).send(body);
      expect([200, 201]).toContain(res.status);
      return res;
   };

   const songs = [];
   for (const title of TITLES) {
      const song = await Music.create({ title, artist: artist._id, fileId: 'f', filePath: '/f.mp3', status: 'active' });
      songs.push(song);
      await send('post', `/music/play/${song._id}`);
      await send('post', '/likes/like', { songId: song._id });
   }
   const ids = songs.map(({ _id }) => _id);
   const playlist = await Playlist.create({ title: 'My mix', user: user._id, songs: ids });
   await send('post', '/queue/set', { queue: ids, currentIndex: 2 });

   const titlesOf = (list) => list.map((item) => (item.song || item).title).sort();
   const readAll = async () => ({
      history: titlesOf((await send('get', '/music/history')).body.history),
      likes: titlesOf((await send('get', '/likes/user')).body.songs),
      playlist: titlesOf((await send('get', `/playlists/${playlist._id}`)).body.playlist.songs),
      queue: titlesOf((await send('get', '/queue/all')).body.queue)
   });
   expect(await readAll()).toEqual({ history: TITLES, likes: TITLES, playlist: TITLES, queue: TITLES });

   await send('delete', `/music/${ids[1]}`, undefined, artistCookie);

   const left = ['First', 'Third'];
   expect(await readAll()).toEqual({ history: left, likes: left, playlist: left, queue: left });
   // The song that plays is still the same one, although its place has changed.
   expect((await send('get', '/queue/current')).body).toMatchObject({ currentIndex: 1, song: { title: 'Third' } });
});

// A tap on an artist plays the songs, and without one the app could only say "no songs yet".
test('the search offers an artist as long as there is a song of them for everybody', async () => {
   const { user: artist, cookie: artistCookie } = await createAuthedUser({ role: 'artist', username: 'Komiku' });
   const { user: shy } = await createAuthedUser({ role: 'artist', username: 'Komiku at home' });
   const { cookie } = await createAuthedUser();
   const find = async () => (await request(app).get('/api/music/search/artists?q=komi').set('Cookie', [cookie]).expect(200)).body.results.map(({ username }) => username);
   const make = (owner, more) => Music.create({ title: 'Bubbles', artist: owner._id, fileId: 'f', filePath: '/f.mp3', status: 'active', ...more });
   const song = await make(artist);
   await make(shy, { visibility: 'private' });
   await make(shy, { visibility: 'unlisted' });
   await make(shy, { status: 'processing' });
   await make(shy, { isDeleted: true, deletedAt: new Date() }); // removed is removed, whatever the status says
   expect(await find()).toEqual(['Komiku']);

   await request(app).delete(`/api/music/${song._id}`).set('Cookie', [artistCookie]).expect(200);

   expect(await find()).toEqual([]);
});

// These pages say how many songs an album or a playlist has. The page of the album itself never counted a removed one.
test('the studio and the admin pages do not count a removed song', async () => {
   const { user: artist, cookie: artistCookie } = await createAuthedUser({ role: 'artist', artistVerification: { status: 'approved', isVerified: true } });
   const { cookie: adminCookie } = await createAuthedUser({ role: 'admin' });
   const songs = await Music.create(TITLES.map((title) => ({ title, artist: artist._id, fileId: 'f', filePath: '/f.mp3', status: 'active' })));
   await Album.create({ title: 'Album', artist: artist._id, musics: songs });
   await Playlist.create({ title: 'My mix', user: artist._id, songs });
   const ask = async (method, path, as) => (await request(app)[method](`/api${path}`).set('Cookie', [as]).expect(200)).body;
   const countAll = async () => [
      (await ask('get', '/music/my-albums', artistCookie)).albums[0].musics.length,
      (await ask('get', '/admin/albums', adminCookie)).albums[0].musics.length,
      (await ask('get', '/admin/playlists', adminCookie)).playlists[0].songs.length
   ];
   expect(await countAll()).toEqual([3, 3, 3]);

   await ask('delete', `/music/${songs[1]._id}`, artistCookie);

   expect(await countAll()).toEqual([2, 2, 2]);
});
