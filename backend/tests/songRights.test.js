const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');
const Album = require('../src/models/album.model');
const Music = require('../src/models/music.model');
const Plan = require('../src/models/plan.model');
const Playlist = require('../src/models/playlist.model');
const { loadPlanCache } = require('../src/services/planCache.service');

jest.mock('../src/services/storage.service', () => ({ getSignedFileUrl: (filePath) => `https://ik.example.com${filePath}` }));

const KINDS = {
   known: { source: 'youtube', youtubeId: 'abcdefghijk' },
   public: {},
   unlisted: { visibility: 'unlisted' },
   private: { visibility: 'private' },
   premium: { premiumOnly: true },
   removed: { isDeleted: true, deletedAt: new Date(), status: 'disabled' }
};

// Who finds, keeps and plays which song. The rule stands in many queries (music.service.js, music.controller.js,
// playlist.service.js, accessControl.js, mediaAccess.middleware.js), and this table keeps them together.
// A kind that is not named is closed. A known song plays through YouTube, so "stream" never has it.
const LISTS = 'search, all songs, trending';
const RIGHTS = {
   'a guest': {
      [LISTS]: 'known public premium',
      album: 'known public unlisted premium',
      'page of the artist, like, queue, playlist, can-stream, stream, download': ''
   },
   'a listener on Free': {
      [LISTS]: 'known public premium',
      'page of the artist, playlist': 'known public premium',
      'album, like, queue': 'known public unlisted premium',
      'can-stream, stream': 'public unlisted',
      download: ''
   },
   'a listener who pays': {
      [LISTS]: 'known public premium',
      'page of the artist, playlist': 'known public premium',
      'album, like, queue': 'known public unlisted premium',
      'can-stream, stream, download': 'public unlisted premium'
   },
   'the artist, on Free': {
      [LISTS]: 'known public premium',
      'page of the artist, album, like, queue, playlist': 'known public unlisted private premium',
      'can-stream, stream': 'public unlisted private premium',
      download: ''
   },
   'an admin on Free': {
      [LISTS]: 'known public premium',
      'page of the artist, album': 'known public unlisted private premium',
      'like, queue': 'known public unlisted premium',
      playlist: 'known public premium',
      'can-stream, stream': 'public unlisted',
      download: ''
   }
};

let app;
let artist;
let songs;
let album;

const ask = (cookie, method, address, body) => request(app)[method](`/api${address}`).set('Cookie', [cookie]).send(body);

/** One request gives the whole list. */
const listed = async (cookie, address) => {
   const { text } = await ask(cookie, 'get', address);
   return Object.keys(KINDS).filter((kind) => text.includes(`"Song ${kind}"`)).join(' ');
};

/** One request for each song. */
const allowed = async (cookie, method, address, body = () => undefined) => {
   const open = [];
   for (const [kind, { _id }] of Object.entries(songs)) {
      const { status } = await ask(cookie, method, address.replace(':songId', _id), body(_id));
      if (status < 400) open.push(kind);
   }
   return open.join(' ');
};

const findRights = async ({ user, cookie }) => {
   const playlist = user && await Playlist.create({ title: 'Mixtape', user: user._id });
   return {
      search: await listed(cookie, '/music/search/songs?q=song'),
      'all songs': await listed(cookie, '/music/all-songs'),
      trending: await listed(cookie, '/music/trending'),
      album: await listed(cookie, `/music/albums/${album._id}`),
      'page of the artist': await listed(cookie, `/music/artist/${artist.user._id}/songs`),
      like: await allowed(cookie, 'post', '/likes/like', (songId) => ({ songId })),
      queue: await allowed(cookie, 'post', '/queue/add', (songId) => ({ songId })),
      playlist: await allowed(cookie, 'post', '/playlists/add-song', (songId) => ({ songId, playlistId: playlist?._id })),
      'can-stream': await allowed(cookie, 'get', '/music/can-stream/:songId'),
      stream: await allowed(cookie, 'get', '/music/stream/:songId'),
      download: await allowed(cookie, 'get', '/music/download/:songId')
   };
};

beforeAll(async () => {
   await connect();
   app = require('../src/app');
});

beforeEach(async () => {
   await Plan.create({
      planKey: 'pro', name: 'Pro', level: 1, stripeProductId: 'prod_1', isActive: true,
      prices: [{ stripePriceId: 'price_1', interval: 'monthly', amount: 999, currency: 'usd', active: true }],
      features: { dailyPlayLimit: null, canDownload: true, maxDownloads: null, adFree: true }
   });
   await loadPlanCache();
   artist = await createAuthedUser({ role: 'artist', artistVerification: { status: 'approved', isVerified: true } });
   songs = {};
   for (const [kind, fields] of Object.entries(KINDS)) {
      const file = fields.source ? {} : { fileId: kind, filePath: `/songs/${kind}.mp3` };
      songs[kind] = await Music.create({ title: `Song ${kind}`, artist: artist.user._id, status: 'active', ...file, ...fields });
   }
   album = await Album.create({ title: 'Album', artist: artist.user._id, status: 'active', musics: Object.values(songs).map(({ _id }) => _id) });
});

afterEach(clearDatabase);
afterAll(closeDatabase);

const PAID = { subscription: { plan: 'pro', billingInterval: 'monthly', status: 'active', stripeSubscriptionId: 'sub_1' } };
const PEOPLE = {
   'a guest': () => ({ cookie: '' }),
   'a listener on Free': () => createAuthedUser(),
   'a listener who pays': () => createAuthedUser(PAID),
   'the artist, on Free': () => artist,
   'an admin on Free': () => createAuthedUser({ role: 'admin' })
};

it.each(Object.keys(RIGHTS))('%s has the songs of the table', async (name) => {
   const expected = Object.entries(RIGHTS[name])
      .flatMap(([doors, kinds]) => doors.split(', ').map((door) => [door, kinds]));

   expect(await findRights(await PEOPLE[name]())).toEqual(Object.fromEntries(expected));
});
