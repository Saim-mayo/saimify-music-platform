const mockFiles = {};

jest.mock('axios');
jest.mock('../src/services/storage.service', () => ({
   uploadFile: jest.fn(async (buffer, name, folder, { isPrivate }) => {
      const file = { fileId: `new-${name}`, filePath: `/${folder}/new-${name}`, isPrivateFile: isPrivate, sound: buffer };
      mockFiles[file.fileId] = file;
      return { fileId: file.fileId, filePath: file.filePath, fileSize: buffer.length };
   }),
   imagekitClient: { files: { get: jest.fn(async (id) => mockFiles[id]) } }
}));

const axios = require('axios');
const mongoose = require('mongoose');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { uploadFile } = require('../src/services/storage.service');
const { makeSongsPrivate } = require('../src/scripts/makeSongsPrivate');
const Music = require('../src/models/music.model');

const addSong = (title, isPrivateFile) => {
   const fileId = `id-${title}`;
   mockFiles[fileId] = { fileId, name: `${title}.mp3`, url: `https://cdn.test/${title}.mp3`, isPrivateFile };
   return Music.create({ title, artist: new mongoose.Types.ObjectId(), fileId, filePath: `/songs/${title}.mp3` });
};

const load = (song) => Music.findById(song._id).select('+fileId +filePath');

describe('makeSongsPrivate', () => {
   beforeAll(connect);

   beforeEach(async () => {
      await clearDatabase();
      uploadFile.mockClear();
      jest.spyOn(console, 'log').mockImplementation(() => {});
      axios.get.mockImplementation(async (url) => ({ data: Buffer.from(`sound of ${url}`) }));
   });

   afterEach(() => jest.restoreAllMocks());

   afterAll(closeDatabase);

   it('gives a song with a public file a private copy of the same sound', async () => {
      const song = await addSong('open', false);

      await makeSongsPrivate({ apply: true });

      const saved = await load(song);
      expect(saved).toMatchObject({ fileId: 'new-open.mp3', filePath: '/songs/new-open.mp3', title: 'open' });
      expect(mockFiles[saved.fileId].isPrivateFile).toBe(true);
      expect(String(mockFiles[saved.fileId].sound)).toBe('sound of https://cdn.test/open.mp3');
      expect(saved.fileSize).toBe(mockFiles[saved.fileId].sound.length);
      expect(console.log).toHaveBeenCalledWith(expect.stringContaining('id-open'));
   });

   it('skips songs that are private already, also in a second run', async () => {
      await addSong('closed', true);
      await addSong('open', false);

      await makeSongsPrivate({ apply: true });
      await makeSongsPrivate({ apply: true });

      expect(uploadFile).toHaveBeenCalledTimes(1);
   });

   it('only lists the songs without --apply', async () => {
      const song = await addSong('open', false);

      await makeSongsPrivate();

      expect(uploadFile).not.toHaveBeenCalled();
      expect((await load(song)).fileId).toBe('id-open');
      expect(console.log).toHaveBeenCalledWith('open: public file id-open');
   });

   it('keeps the old file when the new one is not complete, and names the song', async () => {
      const song = await addSong('open', false);
      uploadFile.mockResolvedValueOnce({ fileId: 'half', filePath: '/songs/half.mp3', fileSize: 3 });

      await expect(makeSongsPrivate({ apply: true })).rejects.toThrow('open: the new file is not complete');

      expect((await load(song)).fileId).toBe('id-open');
   });
});
