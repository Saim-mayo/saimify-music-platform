const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');

// The files are not what this is about.
jest.mock('../src/services/storage.service', () => ({
   uploadFile: jest.fn(async () => ({ fileId: 'file', filePath: '/songs/take.mp3', url: '', fileSize: 3 }))
}));

const { fileTypeFromBuffer } = require('file-type');
const Music = require('../src/models/music.model');
const Album = require('../src/models/album.model');
const Playlist = require('../src/models/playlist.model');

let app;
let user;
let cookie;
let song;

beforeAll(async () => {
   await connect();
   app = require('../src/app');
   fileTypeFromBuffer.mockResolvedValue({ mime: 'audio/mpeg', ext: 'mp3' });
});

beforeEach(async () => {
   ({ user, cookie } = await createAuthedUser({
      role: 'artist',
      artistVerification: { status: 'approved', isVerified: true }
   }));
   song = await Music.create({ title: 'First song', artist: user._id, fileId: 'file', filePath: '/songs/first.mp3' });
});

afterEach(async () => {
   await clearDatabase();
});

afterAll(async () => {
   await closeDatabase();
});

const send = (method, path) => request(app)[method](`/api${path}`).set('Cookie', [cookie]);

const uploadSong = (title) => send('post', '/music/upload').field('title', title)
   .attach('music', Buffer.from('mp3'), { filename: 'take.mp3', contentType: 'audio/mpeg' });

describe.each([
   {
      kind: 'playlist',
      longest: 100,
      Model: Playlist,
      create: (title) => send('post', '/playlists').send({ title }),
      change: (id, body) => send('put', `/playlists/${id}`).send(body),
      makeOld: (title) => Playlist.create({ title, user: user._id })
   },
   {
      kind: 'song',
      longest: 120,
      Model: Music,
      create: uploadSong,
      change: (id, body) => send('patch', `/music/${id}`).send(body),
      makeOld: (title) => Music.create({ title, artist: user._id, fileId: 'file', filePath: '/songs/old.mp3' })
   },
   {
      kind: 'album',
      longest: 100,
      Model: Album,
      create: (title) => send('post', '/music/album').send({ title, musics: [String(song._id)] }),
      change: (id, body) => send('patch', `/music/albums/${id}`).send(body),
      makeOld: (title) => Album.create({ title, artist: user._id, musics: [song._id] })
   }
])('the title of a new or changed $kind', ({ longest, Model, create, change, makeOld }) => {
   const LONGEST = 'x'.repeat(longest);
   const WRONG = ['x', '', '   ', `${LONGEST}x`, ['one', 'two']];

   it('is one text of the right length', async () => {
      for (const title of WRONG) expect({ title, status: (await create(title)).status }).toEqual({ title, status: 400 });
      expect(await Model.countDocuments({ _id: { $ne: song._id } })).toBe(0);

      expect((await create(`  ${LONGEST}  `)).status).toBe(201);
      expect(await Model.countDocuments({ title: LONGEST })).toBe(1);
   });

   it('has the same rule when it changes', async () => {
      const { id } = await makeOld('Old title');

      for (const title of [...WRONG, 12345, null]) {
         expect({ title, status: (await change(id, { title })).status }).toEqual({ title, status: 400 });
      }
      expect((await Model.findById(id)).title).toBe('Old title');

      expect((await change(id, { title: `  ${LONGEST}  ` })).status).toBe(200);
      expect((await Model.findById(id)).title).toBe(LONGEST);
   });

   it('can stay longer than that when it is from before the rule', async () => {
      const oldTitle = 'o'.repeat(longest + 50);
      const { id } = await makeOld(oldTitle);

      expect((await change(id, { visibility: 'private' })).status).toBe(200);
      // The forms send the title with every change.
      expect((await change(id, { title: oldTitle, visibility: 'private' })).status).toBe(200);
      expect((await change(id, { title: `${oldTitle}!` })).status).toBe(400);

      expect((await Model.findById(id)).title).toBe(oldTitle);
   });
});

// "More by" and a tap on the singer in the search leave out the older copy of a song.
it('tells songs apart in the letters of every language', async () => {
   // U+FE0F makes an emoji coloured.
   const titles = ['دل دل پاکستان', 'جان من', 'عشق', 'दिल', 'दाल', 'Été', 'Ôté', '!!!', '???', '❤\uFE0F', '☀\uFE0F', 'tum hi-ho'];
   const olderCopies = ['Tum Hi Ho', 'दिल ❤\uFE0F', 'Été'.normalize('NFD')];
   for (const title of [...olderCopies, ...titles]) expect((await uploadSong(title)).status).toBe(201);

   const { body } = await send('get', `/music/artist/${user._id}/songs`).expect(200);

   expect(body.songs.map(({ title }) => title).sort()).toEqual(titles.toSorted());
});
