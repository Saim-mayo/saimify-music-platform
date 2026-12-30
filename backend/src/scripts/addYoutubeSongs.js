/**
 * Adds the songs of demo/youtube.json. They play in the YouTube player, so no
 * file is copied: only the id, and title and picture as YouTube gives them.
 *
 *   node src/scripts/addYoutubeSongs.js          only shows what it would do
 *   node src/scripts/addYoutubeSongs.js --write  writes into the database of MONGO_URI
 *
 * It can be run again: a video is in the database once, and title and picture
 * are brought up to date.
 */
/* global fetch, AbortSignal */
require('dotenv').config();
const mongoose = require('mongoose');

const env = require('../config/env');
const Music = require('../models/music.model');
const { ensureArtist } = require('./seedDemoData');
const list = require('../../demo/youtube.json');

// All videos belong to one account of Saimify. No account in the name of a singer.
const ACCOUNT = {
  username: 'saimify_charts',
  email: 'charts@saimify.invalid',
  bio: 'Popular songs, played through YouTube.'
};

// Without a key. It refuses videos that other sites may not show.
const askYouTube = async (youtubeId) => {
  const video = encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`);
  const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${video}`, {
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return null;
  const { title } = await response.json();
  return { title };
};

const addYoutubeSongs = async ({ songs = list, write = false, lookUp = askYouTube, log = console.log } = {}) => {
  const artist = write ? await ensureArtist(ACCOUNT) : null;
  const result = { added: 0, updated: 0, skipped: [] };

  for (const { youtubeId, artistName, genre } of songs) {
    // No answer is not a "no": the message says which of the two it was.
    let reason = 'YouTube does not give it to other sites';
    const video = await lookUp(youtubeId).catch((error) => {
      reason = `no answer from YouTube (${error.message}), run the script again`;
      return null;
    });
    if (!video) {
      result.skipped.push(youtubeId);
      log(`SKIPPED ${youtubeId}: ${reason}`);
      continue;
    }
    log(`${youtubeId} ${video.title}`);
    if (!write) continue;

    const song = await Music.findOne({ youtubeId }) || new Music({
      source: 'youtube',
      youtubeId,
      artist: artist._id,
      status: 'active'
    });
    const isNew = song.isNew;
    // A song that an admin has removed or disabled stays as it is.
    song.set({
      title: video.title,
      artistName,
      genre,
      // 320 x 180, the shape of a video, without black bars.
      coverUrl: `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`
    });
    await song.save();
    result[isNew ? 'added' : 'updated'] += 1;
  }

  return result;
};

const run = async () => {
  const write = process.argv.includes('--write');
  if (write) await mongoose.connect(env.MONGO_URI);
  const result = await addYoutubeSongs({ write });
  console.log(write
    ? `Added ${result.added}, updated ${result.updated}, skipped ${result.skipped.length}`
    : 'Nothing was written. Run with --write to add the songs.');
};

if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Adding songs failed:', err.message);
      process.exit(1);
    });
}

module.exports = { addYoutubeSongs };
