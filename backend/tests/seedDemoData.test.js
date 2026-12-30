const fs = require('fs');
const os = require('os');
const path = require('path');

let mockUploads = 0;
jest.mock('../src/services/storage.service', () => ({
   uploadFile: jest.fn(async (buffer, name, folder = 'ytmusic-clone') => {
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
const { seedDemoData } = require('../src/scripts/seedDemoData');
const catalog = require('../demo/catalog.json');
const User = require('../src/models/user.model');
const Album = require('../src/models/album.model');
const Music = require('../src/models/music.model');

const COVER_DIR = path.join(__dirname, '../demo/covers');
const albums = catalog.artists.flatMap((artist) => artist.albums);
const songs = albums.flatMap((album) => album.songs);

describe('demo catalog', () => {
   test('every song names the page it comes from, and nothing is listed twice', () => {
      for (const song of songs) {
         expect(song.source).toMatch(/^https:\/\/freemusicarchive\.org\/music\/[^/]+\/[^/]+\/[^/]+\/$/);
      }
      expect(new Set(songs.map((song) => song.slug)).size).toBe(songs.length);
   });

   test('every song and album has a cover and a genre the app knows', () => {
      for (const { slug } of [...songs, ...albums]) {
         expect(fs.existsSync(path.join(COVER_DIR, `${slug}.webp`))).toBe(true);
      }
      for (const album of albums) {
         expect(MUSIC_GENRES).toContain(album.genre);
      }
   });

   test('the artist accounts use an address that can never receive email', () => {
      for (const artist of catalog.artists) {
         expect(artist.email).toMatch(/@example\.com$/);
      }
   });
});

describe('seedDemoData', () => {
   let musicDir;

   beforeAll(async () => {
      await connect();
      musicDir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-music-'));
      for (const song of songs) {
         fs.writeFileSync(path.join(musicDir, `${song.slug}.mp3`), `sound of ${song.slug}`);
      }
      jest.spyOn(console, 'log').mockImplementation(() => {});
   });

   beforeEach(async () => {
      await clearDatabase();
      uploadFile.mockClear();
   });

   afterAll(async () => {
      jest.restoreAllMocks();
      fs.rmSync(musicDir, { recursive: true, force: true });
      await closeDatabase();
   });

   test('adds the artists, songs and albums of the catalog', async () => {
      await seedDemoData(musicDir);

      const artists = await User.find({ role: 'artist' });
      expect(artists.map((artist) => artist.username).sort())
         .toEqual(catalog.artists.map((artist) => artist.username).sort());
      expect(artists.every((artist) => artist.isEmailVerified && artist.artistVerification.isVerified)).toBe(true);

      for (const album of albums) {
         const saved = await Album.findOne({ title: album.title }).populate('musics', 'title genre status visibility');
         expect(saved.coverUrl).toContain(`${album.slug}.webp`);
         expect(saved.musics.map((song) => song.title)).toEqual(album.songs.map((song) => song.title));
         expect(saved.musics.every((song) => song.genre === album.genre && song.status === 'active')).toBe(true);
      }

      const premium = await Music.find({ premiumOnly: true });
      expect(premium.map((song) => song.title).sort())
         .toEqual(songs.filter((song) => song.premiumOnly).map((song) => song.title).sort());
   });

   test('a second run adds nothing and uploads nothing', async () => {
      await seedDemoData(musicDir);
      uploadFile.mockClear();

      await seedDemoData(musicDir);

      expect(uploadFile).not.toHaveBeenCalled();
      expect(await User.countDocuments()).toBe(catalog.artists.length);
      expect(await Music.countDocuments()).toBe(songs.length);
      expect(await Album.countDocuments()).toBe(albums.length);
   });

   test('a missing file is named, and nothing is written', async () => {
      const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-empty-'));

      await expect(seedDemoData(empty)).rejects.toThrow(`${songs[0].slug}.mp3`);

      expect(await User.countDocuments()).toBe(0);
      fs.rmSync(empty, { recursive: true, force: true });
   });
});
