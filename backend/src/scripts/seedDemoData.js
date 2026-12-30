/**
 * Puts the demo content on the site: the public domain songs listed in
 * demo/catalog.json, with their artists and albums.
 *
 *   node src/scripts/seedDemoData.js <folder with the mp3 files>
 *
 * The mp3 files are not in this repository. For each song the catalog names
 * the page to download it from ("source") and the file name ("slug").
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

const COVER_DIR = path.join(__dirname, '../../demo/covers');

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

const ensureSong = async (song, { artist, genre, musicDir }) => {
  const existing = await Music.findOne({ title: song.title, artist: artist._id, isDeleted: false });
  if (existing) return existing;

  return createSongService({
    title: song.title,
    file: readFile(musicDir, `${song.slug}.mp3`),
    cover: readFile(COVER_DIR, `${song.slug}.webp`),
    userId: artist._id,
    premiumOnly: song.premiumOnly === true,
    genre
  });
};

const ensureAlbum = async (album, { artist, musics }) => {
  const existing = await Album.findOne({ title: album.title, artist: artist._id, isDeleted: false });
  if (existing) return existing;

  return createAlbumService({
    title: album.title,
    musics,
    cover: readFile(COVER_DIR, `${album.slug}.webp`),
    userId: artist._id,
    genre: album.genre
  });
};

const seedDemoData = async (musicDir) => {
  const songs = catalog.artists.flatMap((artist) => artist.albums).flatMap((album) => album.songs);
  const missing = songs
    .map((song) => `${song.slug}.mp3`)
    .filter((name) => !fs.existsSync(path.join(musicDir, name)));

  // Checked before anything is written, so there is no half filled site.
  if (missing.length) {
    throw new Error(`Not found in ${musicDir}: ${missing.join(', ')}`);
  }

  for (const entry of catalog.artists) {
    const artist = await ensureArtist(entry);

    for (const album of entry.albums) {
      const musics = [];
      for (const song of album.songs) {
        const saved = await ensureSong(song, { artist, genre: album.genre, musicDir });
        musics.push(saved._id);
      }
      await ensureAlbum(album, { artist, musics });
      console.log(`${entry.username} / ${album.title}: ${musics.length} songs`);
    }
  }
};

const run = async () => {
  if (env.NODE_ENV === 'production') throw new Error('Seeding disabled in production');

  const [musicDir] = process.argv.slice(2);
  if (!musicDir) throw new Error('Name the folder with the mp3 files');

  await mongoose.connect(env.MONGO_URI);
  await seedDemoData(musicDir);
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

module.exports = { ensureArtist, seedDemoData };
