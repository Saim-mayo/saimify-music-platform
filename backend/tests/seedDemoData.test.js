const fs = require('fs');
const os = require('os');
const path = require('path');

let mockUploads = 0;
jest.mock('../src/services/storage.service', () => ({
   uploadFile: jest.fn(async (buffer, name, folder) => {
      mockUploads += 1;
      return {
         fileId: `file-${mockUploads}`,
         filePath: `/${folder}/${name}`,
         url: `https://cdn.test/${folder}/${name}`,
         fileSize: buffer.length
      };
   })
}));

const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { uploadFile } = require('../src/services/storage.service');
const { MUSIC_GENRES } = require('../src/constants/musicGenres');
const { filesOf, seedDemoData } = require('../src/scripts/seedDemoData');
const catalog = require('../demo/catalog.json');
const User = require('../src/models/user.model');
const Album = require('../src/models/album.model');
const Music = require('../src/models/music.model');

const LICENCE_PAGE = path.join(__dirname, '../../frontend/public/credits.html');
const albums = catalog.artists.flatMap((artist) => artist.albums);
const songs = albums.flatMap((album) => album.songs);
const files = albums.flatMap(filesOf);

describe('demo catalog', () => {
   test('every album has a licence that lets this app share it, and a genre the app knows', () => {
      for (const album of albums) {
         for (const licence of [album.licence, ...album.songs.map((song) => song.licence).filter(Boolean)]) {
            // Not "NC": the app has plans with a price. "ND" is no problem, a song plays whole and unchanged.
            expect(licence).toMatch(/^CC(0 1\.0| BY(-SA|-ND)? [34]\.0)$/);
            expect(catalog.licences[licence]).toMatch(/^https:\/\/creativecommons\.org\/(licenses|publicdomain)\//);
         }
         expect(MUSIC_GENRES).toContain(album.genre);
      }
      expect(new Set(files).size).toBe(files.length);
   });

   // The licences ask for it: artist, title, source and licence of every song.
   test('the page with the licences names every song', () => {
      const page = fs.readFileSync(LICENCE_PAGE, 'utf8').replaceAll('&amp;', '&').replaceAll('&quot;', '"');
      const links = [...page.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(([, address, name]) => `${name} ${address}`);

      expect(links).toEqual(expect.arrayContaining(catalog.artists.flatMap((artist) => [
         `${artist.username} ${artist.source}`,
         ...artist.albums.flatMap((album) => [
            ...[album, ...album.songs].map(({ title, source }) => `${title} ${source}`),
            ...[album, ...album.songs].filter(({ licence }) => licence).map(({ licence }) => `${licence} ${catalog.licences[licence]}`)
         ])
      ])));
      for (const { credit } of [...albums, ...songs]) if (credit) expect(page).toContain(credit);
   });

   test('the artist accounts use an address that can never receive email', () => {
      for (const artist of catalog.artists) {
         expect(artist.email).toMatch(/@example\.com$/);
      }
   });
});

describe('seedDemoData', () => {
   let folder;

   beforeAll(async () => {
      await connect();
      folder = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-music-'));
      for (const name of files) fs.writeFileSync(path.join(folder, name), `content of ${name}`);
      jest.spyOn(console, 'log').mockImplementation(() => {});
   });

   beforeEach(async () => {
      await clearDatabase();
      uploadFile.mockClear();
   });

   afterAll(async () => {
      jest.restoreAllMocks();
      fs.rmSync(folder, { recursive: true, force: true });
      await closeDatabase();
   });

   test('adds the artists, songs and albums of the catalog', async () => {
      await seedDemoData(folder);

      const artists = await User.find({ role: 'artist' });
      expect(artists.map((artist) => artist.username).sort())
         .toEqual(catalog.artists.map((artist) => artist.username).sort());
      expect(artists.every((artist) => artist.isEmailVerified && artist.artistVerification.isVerified)).toBe(true);

      for (const album of albums) {
         const saved = await Album.findOne({ title: album.title }).populate('musics').populate('artist', 'username');
         expect(saved.coverUrl).toContain(`${album.slug}.jpg`);
         expect(saved.musics.map((song) => song.title)).toEqual(album.songs.map((song) => song.title));
         saved.musics.forEach((song, i) => {
            const { slug, cover, artistName } = album.songs[i];
            // The search looks for the singer in artistName. Free music is never only for a paid plan.
            expect(song).toMatchObject({ genre: album.genre, status: 'active', premiumOnly: false, artistName: artistName || saved.artist.username });
            expect(song.coverUrl).toBe(cover ? `https://cdn.test/covers/${slug}.jpg` : saved.coverUrl);
         });
      }
   });

   test('the first album of the catalog is the newest one, so it stands first in the app', async () => {
      await seedDemoData(folder);

      const newestFirst = await Album.find().sort({ _id: -1 });
      expect(newestFirst.map((album) => album.title)).toEqual(albums.map((album) => album.title));
   });

   test('stores every picture once, also the one that all songs of an album show', async () => {
      await seedDemoData(folder);

      const pictures = uploadFile.mock.calls.map(([, name]) => name).filter((name) => name.endsWith('.jpg'));
      expect(pictures.sort()).toEqual(files.filter((name) => name.endsWith('.jpg')).sort());
   });

   test('a second run adds nothing and uploads nothing', async () => {
      await seedDemoData(folder);
      uploadFile.mockClear();

      await seedDemoData(folder);

      expect(uploadFile).not.toHaveBeenCalled();
      expect(await User.countDocuments()).toBe(catalog.artists.length);
      expect(await Music.countDocuments()).toBe(songs.length);
      expect(await Album.countDocuments()).toBe(albums.length);
   });

   test('a second run leaves out what an admin has removed, and goes on', async () => {
      await seedDemoData(folder);
      const gone = { isDeleted: true, deletedAt: new Date(), status: 'disabled' };
      await Music.updateOne({ title: songs[0].title }, gone);
      await Album.updateOne({ title: albums[0].title }, gone);
      uploadFile.mockClear();

      await seedDemoData(folder);

      expect(uploadFile).not.toHaveBeenCalled();
      expect(await Music.find({ title: songs[0].title })).toEqual([expect.objectContaining({ isDeleted: true })]);
      expect(await Album.find({ title: albums[0].title })).toEqual([expect.objectContaining({ isDeleted: true })]);
   });

   test('a missing file is named, and nothing is written', async () => {
      const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-empty-'));

      await expect(seedDemoData(empty)).rejects.toThrow(`${songs[0].slug}.mp3`);

      expect(await User.countDocuments()).toBe(0);
      fs.rmSync(empty, { recursive: true, force: true });
   });
});
