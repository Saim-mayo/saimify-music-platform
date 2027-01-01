/**
 * Adds the songs of demo/youtube.json. They play in the YouTube player, so no
 * file is copied: only the id, and title and picture as YouTube gives them.
 *
 *   node src/scripts/addYoutubeSongs.js          only shows what it would do
 *   node src/scripts/addYoutubeSongs.js --write  writes into the database of MONGO_URI
 *
 * It can be run again: a video is in the database once, and title and picture
 * are brought up to date.
 *
 * "was" in the list is the id of an older upload of the same song. The song
 * gets the new video and keeps its likes, its plays and its place in playlists.
 * The app shows the songs in the order of the list.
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
  // Too many questions, or a fault over there. That says nothing about the video.
  if (response.status === 429 || response.status >= 500) throw new Error(`status ${response.status}`);
  if (!response.ok) return null;
  const { title } = await response.json();
  return { title };
};

// One after the other, some hundred songs take minutes.
const tenAtATime = async (items, task) => {
  for (let at = 0; at < items.length; at += 10) {
    await Promise.all(items.slice(at, at + 10).map((item, i) => task(item, at + i)));
  }
};

const addYoutubeSongs = async ({ songs = list, write = false, lookUp = askYouTube, log = console.log } = {}) => {
  const artist = write ? await ensureArtist(ACCOUNT) : null;
  const ids = songs.flatMap(({ youtubeId, was }) => [youtubeId, was]).filter(Boolean);
  const known = new Map(write ? (await Music.find({ youtubeId: { $in: ids } })).map((song) => [song.youtubeId, song]) : []);
  const result = { added: 0, updated: 0, skipped: [] };
  const now = Date.now();
  // The newest song stands first, and Mongoose does not let anybody change this field.
  const giveItsPlace = (song, place) => Music.collection.updateOne({ _id: song._id }, { $set: { createdAt: new Date(now - place) } });

  await tenAtATime(songs, async ({ youtubeId, was, artistName, genre }, place) => {
    const old = known.get(youtubeId) || known.get(was);
    // No answer is not a "no": the message says which of the two it was.
    let problem;
    const video = await lookUp(youtubeId).catch((error) => {
      problem = error.message;
      return null;
    });
    if (!video) {
      result.skipped.push(youtubeId);
      log(`SKIPPED ${youtubeId}: ${problem ? `no answer from YouTube (${problem}), run the script again` : 'YouTube does not give it to other sites'}`);
      // What is in the app keeps its place. Only a song whose own video is closed now goes behind the others.
      if (old && (problem || old.youtubeId !== youtubeId)) await giveItsPlace(old, place);
      return;
    }
    log(`${youtubeId} ${video.title}`);
    if (!write) return;

    const song = old || new Music({
      source: 'youtube',
      artist: artist._id,
      status: 'active'
    });
    const isNew = song.isNew;
    // A song that an admin has removed or disabled stays as it is.
    song.set({
      youtubeId,
      title: video.title,
      artistName,
      genre,
      // 320 x 180, the shape of a video, without black bars.
      coverUrl: `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`
    });
    await song.save();
    await giveItsPlace(song, place);
    result[isNew ? 'added' : 'updated'] += 1;
  });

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
