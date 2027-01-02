const http = require('http');

const mockUpload = jest.fn();
const mockDeleteFolder = jest.fn();
const mockListFolders = jest.fn();

// Only what needs the network is replaced. Links are signed by the real library.
jest.mock('@imagekit/nodejs', () => {
   const ImageKit = jest.requireActual('@imagekit/nodejs');
   return jest.fn((options) => ({
      files: { upload: mockUpload },
      folders: { delete: mockDeleteFolder },
      assets: { list: mockListFolders },
      helper: new ImageKit(options).helper
   }));
});

jest.mock('../src/config/env', () => ({
   IMAGE_KIT_PUBLIC_KEY: 'public',
   IMAGE_KIT_PRIVATE_KEY: 'private',
   IMAGE_KIT_URL_ENDPOINT: 'https://ik.example.com/my-id'
}));

// It counts in the database, and there is none here. See demo.test.js.
jest.mock('../src/services/demoRoom.service', () => ({ takeDemoRoom: jest.fn(), giveDemoRoomBack: jest.fn() }));

const ImageKit = jest.requireActual('@imagekit/nodejs');
const { NotFoundError, APIConnectionTimeoutError } = ImageKit;
const { fileTypeFromBuffer } = require('file-type');
const User = require('../src/models/user.model');

describe('storage.service', () => {
   let uploadFile;
   let listDemoFolders;
   let deleteDemoFolder;
   let getSignedFileUrl;

   beforeAll(() => {
      ({ uploadFile, listDemoFolders, deleteDemoFolder, getSignedFileUrl } = require('../src/services/storage.service'));
   });

   beforeEach(() => {
      jest.clearAllMocks();
   });

   it('throws when uploadFile is called without a buffer', async () => {
      await expect(uploadFile(undefined, 'song.mp3')).rejects.toThrow('Missing file');
   });

   it('uploads a file and returns sanitized metadata', async () => {
      mockUpload.mockResolvedValue({
         fileId: 'file_123',
         filePath: '/covers/test.png',
         url: 'https://ik.example.com/covers/test.png',
         size: 2048
      });
      fileTypeFromBuffer.mockResolvedValueOnce({ mime: 'image/png', ext: 'png' });

      const result = await uploadFile(Buffer.from('abc'), 'cover@weird!.png', 'covers');
      expect(result).toEqual(expect.objectContaining({
         fileId: 'file_123',
         filePath: '/covers/test.png',
         url: 'https://ik.example.com/covers/test.png',
         fileSize: 2048
      }));
      expect(mockUpload).toHaveBeenCalledWith(expect.objectContaining({
         folder: 'covers',
         isPrivateFile: false,
         fileName: expect.stringMatching(/^\d+_cover_weird_\.png$/)
      }));

      await uploadFile(Buffer.from('abc'), 'song@weird!.mp3', 'songs', { isPrivate: true });
      expect(mockUpload).toHaveBeenLastCalledWith(expect.objectContaining({
         folder: 'songs',
         isPrivateFile: true,
         fileName: expect.stringMatching(/^\d+_song_weird_\.mp3$/)
      }));
   });

   it('only stores an image under a public address, whatever the browser says', async () => {
      const uploadCover = () => uploadFile(Buffer.from('x'), 'cover.png', 'covers');

      await expect(uploadCover()).rejects.toMatchObject({ statusCode: 400, message: 'Only JPEG, PNG and WebP images are allowed' });
      fileTypeFromBuffer.mockResolvedValueOnce({ mime: 'image/gif', ext: 'gif' });
      await expect(uploadCover()).rejects.toMatchObject({ statusCode: 400 });
      expect(mockUpload).not.toHaveBeenCalled();
   });

   describe('files of a demo account', () => {
      let accounts;

      beforeEach(() => {
         mockUpload.mockResolvedValue({ fileId: 'file_123' });
         accounts = { 'demo-user': { isDemo: true }, 'real-user': { isDemo: false } };
         jest.spyOn(User, 'findById').mockImplementation((id) => ({
            select: () => ({ lean: async () => accounts[id] ?? null })
         }));
      });

      afterEach(() => {
         User.findById.mockRestore();
         fileTypeFromBuffer.mockResolvedValue(null);
      });

      it('get a folder of their own, the files of real people stay where they were', async () => {
         fileTypeFromBuffer.mockResolvedValue({ mime: 'image/png', ext: 'png' });

         await uploadFile(Buffer.from('png'), 'cover.png', 'covers', { ownerId: 'demo-user' });
         expect(mockUpload).toHaveBeenLastCalledWith(expect.objectContaining({ folder: '/demo/demo-user/covers' }));

         await uploadFile(Buffer.from('png'), 'cover.png', 'covers', { ownerId: 'real-user' });
         expect(mockUpload).toHaveBeenLastCalledWith(expect.objectContaining({ folder: 'covers' }));
      });

      it('are not stored without an account, not even in the folders of everybody', async () => {
         await expect(uploadFile(Buffer.from('mp3'), 'song.mp3', 'songs', { ownerId: 'nobody', isPrivate: true }))
            .rejects.toMatchObject({ statusCode: 401, message: 'This account no longer exists' });

         expect(mockUpload).not.toHaveBeenCalled();
      });

      it('are refused when the account is gone after the upload, so nothing is saved for them', async () => {
         mockUpload.mockImplementation(async () => {
            accounts = {};
            return { fileId: 'file_123' };
         });

         await expect(uploadFile(Buffer.from('mp3'), 'song.mp3', 'songs', { ownerId: 'demo-user', isPrivate: true }))
            .rejects.toMatchObject({ statusCode: 401 });
      });

      it('must be images when they get a public address, whatever the browser says', async () => {
         const uploadCover = () => uploadFile(Buffer.from('x'), 'cover.png', 'covers', { ownerId: 'demo-user' });
         const uploadSong = () => uploadFile(Buffer.from('x'), 'song.mp3', 'songs', { ownerId: 'demo-user', isPrivate: true });

         await expect(uploadCover()).rejects.toMatchObject({ statusCode: 400 });
         fileTypeFromBuffer.mockResolvedValue({ mime: 'audio/mpeg', ext: 'mp3' });
         await expect(uploadCover()).rejects.toMatchObject({ statusCode: 400 });
         expect(mockUpload).not.toHaveBeenCalled();

         await uploadSong();
         expect(mockUpload).toHaveBeenLastCalledWith(expect.objectContaining({ folder: '/demo/demo-user/songs', isPrivateFile: true }));
      });

      it('are in folders that ImageKit lists with one short try, the oldest first', async () => {
         const folders = [{ name: 'demo-user', createdAt: '2026-12-01T00:00:00.000Z' }];
         mockListFolders.mockResolvedValue(folders);

         await expect(listDemoFolders()).resolves.toBe(folders);
         expect(mockListFolders).toHaveBeenCalledWith(
            { type: 'folder', path: '/demo', sort: 'ASC_CREATED', limit: 100 },
            { maxRetries: 0, signal: expect.any(AbortSignal) }
         );
      });

      it('are deleted with one short try, and nothing outside of the folder', async () => {
         await deleteDemoFolder('demo-user');

         expect(mockDeleteFolder).toHaveBeenCalledTimes(1);
         expect(mockDeleteFolder).toHaveBeenCalledWith(
            { folderPath: '/demo/demo-user' },
            { maxRetries: 0, signal: expect.any(AbortSignal) }
         );
      });

      it('hold a visitor up for 5 seconds at most, also when ImageKit never ends its answer', async () => {
         const server = http.createServer((req, res) => {
            res.writeHead(200, { 'content-type': 'application/json' });
            res.write('[');
         });
         await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
         const client = new ImageKit({ privateKey: 'private', baseURL: `http://127.0.0.1:${server.address().port}` });
         mockListFolders.mockImplementationOnce((...args) => client.assets.list(...args));
         mockDeleteFolder.mockImplementationOnce((...args) => client.folders.delete(...args));
         const realTimeout = AbortSignal.timeout.bind(AbortSignal);
         const timeout = jest.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => realTimeout(ms / 50));

         await expect(listDemoFolders()).rejects.toThrow();
         await expect(deleteDemoFolder('demo-user')).rejects.toThrow();

         expect(timeout.mock.calls).toEqual([[5000], [5000]]);
         timeout.mockRestore();
         server.closeAllConnections();
         await new Promise((resolve) => { server.close(resolve); });
      });

      it('count as deleted when there is no folder, but not when ImageKit does not answer', async () => {
         mockDeleteFolder.mockRejectedValueOnce(new NotFoundError(404, {}, 'No folder found'));
         await expect(deleteDemoFolder('demo-user')).resolves.toBeUndefined();

         mockDeleteFolder.mockRejectedValueOnce(new APIConnectionTimeoutError());
         await expect(deleteDemoFolder('demo-user')).rejects.toThrow('Request timed out');
      });
   });

   describe('getSignedFileUrl', () => {
      const linkAt = (time, filePath = '/songs/test.mp3') => {
         // The whole clock, because the library reads it with new Date().
         jest.useFakeTimers({ now: new Date(time) });
         return new URL(getSignedFileUrl(filePath));
      };

      afterEach(() => jest.useRealTimers());

      it('throws without a filePath', () => {
         expect(() => getSignedFileUrl()).toThrow('Missing filePath');
      });

      it('signs a link that works for one to two hours', () => {
         const link = linkAt('2026-12-30T10:20:00Z');

         expect(link.origin + link.pathname).toBe('https://ik.example.com/my-id/songs/test.mp3');
         expect(link.searchParams.get('ik-s')).toMatch(/^[0-9a-f]{40}$/);
         expect(Number(link.searchParams.get('ik-t')) * 1000).toBe(new Date('2026-12-30T12:00:00Z').getTime());
      });

      it('gives the same link for the whole hour, so the browser can reuse its copy', () => {
         const first = linkAt('2026-12-30T10:00:00Z').href;

         expect(linkAt('2026-12-30T10:59:59Z').href).toBe(first);
         expect(linkAt('2026-12-30T11:00:00Z').href).not.toBe(first);
      });

      it('signs every song differently', () => {
         const signature = (filePath) => linkAt('2026-12-30T10:20:00Z', filePath).searchParams.get('ik-s');

         expect(signature('/songs/one.mp3')).not.toBe(signature('/songs/two.mp3'));
      });
   });
});
