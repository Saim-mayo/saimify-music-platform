/**
 * Puts the free songs on the site: those of demo/catalog.json, with their
 * artists, albums and covers.
 *
 *   node src/scripts/seedDemoData.js <folder with the mp3 files and covers>
 *
 * The files are not in this repository. For each song and each album the
 * catalog names the page to download it from ("source") and the file name
 * ("slug"): <slug of the song>.mp3 and <slug of the album>.jpg. A song with
 * "cover": true has a picture of its own, <slug of the song>.jpg.
 *
 * The script only adds. What is already there stays as it is, so it can be
 * run again when it stopped halfway.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');

const env = require('../config/env');
const User = require('../models/user.model');
const Album = require('../models/album.model');
const Music = require('../models/music.model');
const { createSongService, createAlbumService } = require('../services/music.service');
const catalog = require('../../demo/catalog.json');

const readFile = (folder, name) => ({
  buffer: fs.readFileSync(path.join(folder, name)),
  originalname: name
});

const ensureArtist = async ({ username, email, bio }) => {
  const existing = await User.findOne({ email });
  if (existing) return existing;

  // This repository is public, so the password must not be in the code.
  // Without DEMO_ARTIST_PASSWORD nobody can log in to these accounts.
  const password = process.env.DEMO_ARTIST_PASSWORD || crypto.randomBytes(24).toString('hex');

  return User.create({
    username,
    email,
    bio,
    password: await bcrypt.hash(password, 12),
    role: 'artist',
    artistVerification: { status: 'approved', isVerified: true },
    isEmailVerified: true
  });
};

// A song or an album that an admin has removed is found too, and stays removed.
const ensureSong = async (song, { artist, album, folder }) => {
  const existing = await Music.findOne({ title: song.title, artist: artist._id });
  const { _id } = existing || await createSongService({
    title: song.title,
    file: readFile(folder, `${song.slug}.mp3`),
    cover: song.cover && readFile(folder, `${song.slug}.jpg`),
    userId: artist._id,
    genre: album.genre
  });
  // Who sings or plays it. The lists show this name, and the search finds it.
  await Music.updateOne({ _id }, { artistName: song.artistName || artist.username });
  return _id;
};

const ensureAlbum = async (album, { artist, musics, folder }) => {
  const existing = await Album.findOne({ title: album.title, artist: artist._id });
  const { coverUrl } = existing || await createAlbumService({
    title: album.title,
    musics,
    cover: readFile(folder, `${album.slug}.jpg`),
    userId: artist._id,
    genre: album.genre
  });

  // The other songs show the picture of their album. It is stored once, so a phone loads it once.
  await Music.updateMany({ _id: { $in: musics }, coverUrl: '' }, { coverUrl });
};

const filesOf = (album) => [
  `${album.slug}.jpg`,
  ...album.songs.map((song) => `${song.slug}.mp3`),
  ...album.songs.filter((song) => song.cover).map((song) => `${song.slug}.jpg`)
];

const seedDemoData = async (folder) => {
  const albums = catalog.artists.flatMap((entry) => entry.albums.map((album) => ({ entry, album })));
  const missing = albums
    .flatMap(({ album }) => filesOf(album))
    .filter((name) => !fs.existsSync(path.join(folder, name)));

  // Checked before anything is written, so there is no half filled site.
  if (missing.length) {
    throw new Error(`Not found in ${folder}: ${missing.join(', ')}`);
  }

  // The app shows the newest album first, so the first one of the list is added last.
  for (const { entry, album } of albums.reverse()) {
    const artist = await ensureArtist(entry);
    const musics = [];
    for (const song of album.songs) musics.push(await ensureSong(song, { artist, album, folder }));
    await ensureAlbum(album, { artist, musics, folder });
    console.log(`${entry.username} / ${album.title}: ${musics.length} songs`);
  }
};

const run = async () => {
  if (env.NODE_ENV === 'production') throw new Error('Seeding disabled in production');

  const [folder] = process.argv.slice(2);
  if (!folder) throw new Error('Name the folder with the mp3 files and covers');

  await mongoose.connect(env.MONGO_URI);
  await seedDemoData(folder);
  console.log('Demo content is ready');
};

if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seeding failed:', err.message);
      process.exit(1);
    });
}

module.exports = { ensureArtist, filesOf, seedDemoData };
