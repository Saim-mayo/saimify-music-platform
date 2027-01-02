const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');
const Album = require('../src/models/album.model');
const Music = require('../src/models/music.model');
const Playlist = require('../src/models/playlist.model');

// docs/API.md says for every address who may use it. Here the wrong people try each of them.
// apiDocs.test.js finds an address that is missing on the page, so a new one comes here by itself.
const text = fs.readFileSync(path.join(__dirname, '../../docs/API.md'), 'utf8');
const doors = [...text.matchAll(/^\| `([A-Z]+) ([^`?]*)[^`]*` \| (\w+) \|/gm)]
   .map(([, method, address, who]) => ({ method, address, who }));

const APPROVED = { role: 'artist', artistVerification: { status: 'approved', isVerified: true } };

let app;
let ids;

const everything = async () => {
   const collections = Object.values(mongoose.connection.collections);
   return Promise.all(collections.map((collection) => collection.find({}).toArray()));
};

/** Tries the doors of these people. The answer names every door that does not say what it should. */
const findOpenDoors = async (people, status, cookie = '') => {
   const open = [];
   for (const { method, address } of doors.filter(({ who }) => people.includes(who))) {
      const url = address.replace(/:(\w+)/g, (_match, name) => ids[name]);
      const res = await request(app)[method.toLowerCase()](url)
         .set('Cookie', [cookie])
         .send(method === 'GET' ? undefined : { title: 'Mine now', message: 'To everybody' });
      if (res.status !== status) open.push(`${method} ${address} answers ${res.status}`);
   }
   return open;
};

beforeAll(async () => {
   await connect();
   app = require('../src/app');
});

beforeEach(async () => {
   const { user: artist } = await createAuthedUser(APPROVED);
   const { user: listener } = await createAuthedUser();
   const song = await Music.create({ title: 'Song', artist: artist._id, fileId: 'file_1', filePath: '/songs/1.mp3', status: 'active' });
   const album = await Album.create({ title: 'Album', artist: artist._id, musics: [song._id] });
   const playlist = await Playlist.create({ title: 'Mixtape', user: listener._id });
   ids = {
      songId: song._id, albumId: album._id, artistId: artist._id, userId: listener._id, playlistId: playlist._id, id: song._id
   };
});

afterEach(clearDatabase);
afterAll(closeDatabase);

describe('The doors of the API', () => {
   it('are all read from the page', () => {
      expect(doors).toHaveLength(text.match(/^\| `[A-Z]+ \//gm).length);
      expect([...new Set(doors.map(({ who }) => who))].sort()).toEqual(['Stripe', 'admin', 'artist', 'everybody', 'owner', 'user']);
   });

   it('are closed for a guest', async () => {
      const before = await everything();

      expect(await findOpenDoors(['user', 'artist', 'owner', 'admin'], 401)).toEqual([]);
      expect(await everything()).toEqual(before);
   });

   it.each([
      ['a listener', {}, ['artist', 'owner', 'admin']],
      ['an artist who waits for the answer', { role: 'artist', artistVerification: { status: 'pending', isVerified: false } }, ['artist', 'owner', 'admin']],
      ['an artist who is not verified', { role: 'artist', artistVerification: { status: 'approved', isVerified: false } }, ['artist', 'owner', 'admin']],
      ['another artist', APPROVED, ['owner', 'admin']]
   ])('are closed for %s', async (_name, account, people) => {
      const { cookie } = await createAuthedUser(account);
      const before = await everything();

      expect(await findOpenDoors(people, 403, cookie)).toEqual([]);
      expect(await everything()).toEqual(before);
   });
});
