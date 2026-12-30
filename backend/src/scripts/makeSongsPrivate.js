/**
 * One time change: gives songs with a public audio file a private one.
 *
 *   node src/scripts/makeSongsPrivate.js            lists the public ones
 *   node src/scripts/makeSongsPrivate.js --apply    changes them
 *
 * ImageKit cannot make an existing file private. So the sound is uploaded
 * again as a private file, and the song uses that one from then on. The old
 * file is not deleted, its id is printed.
 *
 * Songs with a private file are skipped, so the script can be run again when
 * it stopped halfway. Deploy the code with the signed links first, older code
 * cannot play private files.
 */
require('dotenv').config();
const axios = require('axios');
const mongoose = require('mongoose');

const env = require('../config/env');
const Music = require('../models/music.model');
const { uploadFile, imagekitClient } = require('../services/storage.service');

const makePrivate = async (song, file) => {
  const { data: sound } = await axios.get(file.url, { responseType: 'arraybuffer' });
  const copy = await uploadFile(sound, file.name, 'songs', { isPrivate: true });
  if (copy.fileSize !== sound.length) throw new Error('the new file is not complete');

  await Music.updateOne(
    { _id: song._id },
    { fileId: copy.fileId, filePath: copy.filePath, fileSize: copy.fileSize }
  );
};

const makeSongsPrivate = async ({ apply = false } = {}) => {
  const songs = await Music.find().select('title +fileId').lean();

  for (const song of songs) {
    try {
      const file = await imagekitClient.files.get(song.fileId);
      if (file.isPrivateFile) continue;

      if (apply) await makePrivate(song, file);
      console.log(`${song.title}: ${apply ? 'private now, old file' : 'public file'} ${song.fileId}`);
    } catch (error) {
      throw new Error(`${song.title}: ${error.message}`, { cause: error });
    }
  }
};

const run = async () => {
  await mongoose.connect(env.MONGO_URI);
  await makeSongsPrivate({ apply: process.argv.includes('--apply') });
};

if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Stopped:', err.message);
      process.exit(1);
    });
}

module.exports = { makeSongsPrivate };
