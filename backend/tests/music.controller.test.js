const mockCreateSongService = jest.fn();
const mockPlaySongService = jest.fn();
const mockSearchSongsService = jest.fn();
const mockMusicModelFind = jest.fn();
const mockSearchArtistsService = jest.fn();
const mockCreateAlbumService = jest.fn();
const mockGetAllSongsService = jest.fn();
const mockGetAllAlbumsService = jest.fn();
const mockGetAlbumByIdService = jest.fn();
const mockGetTrendingSongsService = jest.fn();
const mockGetUserHistoryService = jest.fn();
const mockGetSignedFileUrl = jest.fn((filePath) => `https://ik.imagekit.io/test${filePath}?ik-s=signature`);
const mockRecordDownload = jest.fn();
const mockGetUserDownloads = jest.fn();

jest.mock('../src/models/music.model', () => ({
   find: mockMusicModelFind
}));

jest.mock('../src/services/music.service', () => ({
   createSongService: mockCreateSongService,
   playSongService: mockPlaySongService,
   searchSongsService: mockSearchSongsService,
   searchArtistsService: mockSearchArtistsService,
   createAlbumService: mockCreateAlbumService,
   getAllSongsService: mockGetAllSongsService,
   getAllAlbumsService: mockGetAllAlbumsService,
   getAlbumByIdService: mockGetAlbumByIdService,
   getTrendingSongsService: mockGetTrendingSongsService,
   getUserHistoryService: mockGetUserHistoryService
}));

jest.mock('../src/services/storage.service', () => ({
   getSignedFileUrl: mockGetSignedFileUrl
}));

jest.mock('../src/services/download.service', () => ({
   recordDownload: mockRecordDownload,
   getUserDownloads: mockGetUserDownloads
}));

const controller = require('../src/controllers/music.controller');

const flush = () => new Promise(resolve => setImmediate(resolve));

const createResponse = () => {
   const res = { statusCode: 200, headers: {}, body: undefined };
   res.status = jest.fn((code) => Object.assign(res, { statusCode: code }));
   res.json = jest.fn((payload) => Object.assign(res, { body: payload }));
   res.set = jest.fn((name, value) => {
      res.headers[name] = value;
      return res;
   });
   res.redirect = jest.fn((code, url) => Object.assign(res, { statusCode: code, headers: { ...res.headers, Location: url } }));

   return res;
};

describe('music.controller', () => {
   beforeEach(() => {
      jest.clearAllMocks();
   });

   it('creates a song and passes the upload result through the response body', async () => {
      mockCreateSongService.mockResolvedValue({ _id: 'song_1' });
      const req = { files: { music: [{ buffer: Buffer.from('a'), originalname: 'song.mp3' }] }, body: { title: 'Song' }, user: { userId: 'u1' } };
      const res = createResponse();
      const next = jest.fn();

      controller.createSong(req, res, next);
      await flush();

      expect(mockCreateSongService).toHaveBeenCalledWith({ title: 'Song', file: req.files.music[0], userId: 'u1', cover: undefined });
      expect(res.statusCode).toBe(201);
      expect(res.body).toEqual({ message: 'Music created successfully', music: { _id: 'song_1' } });
   });

   it('plays a song and returns the updated play count', async () => {
      mockPlaySongService.mockResolvedValue({ playCount: 2 });
      const req = { params: { songId: 'song_1' }, user: { userId: 'u1' } };
      const res = createResponse();
      const next = jest.fn();

      controller.playSong(req, res, next);
      await flush();

      expect(mockPlaySongService).toHaveBeenCalledWith({ songId: 'song_1', userId: 'u1' });
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: 'Song played', playCount: 2 });
   });

   it('searches songs and artists with query validation and response totals', async () => {
      mockSearchSongsService.mockResolvedValue([{ title: 'Song' }]);
      mockSearchArtistsService.mockResolvedValue([{ username: 'Artist' }]);

      const songsReq = { query: { q: ' my ' }, user: { userId: 'u1' } };
      const songsRes = createResponse();
      controller.searchSongs(songsReq, songsRes, jest.fn());
      await flush();
      expect(mockSearchSongsService).toHaveBeenCalledWith('my');
      expect(songsRes.statusCode).toBe(200);
      expect(songsRes.body).toEqual({ total: 1, results: [{ title: 'Song' }] });

      const artistsReq = { query: { q: 'art' }, user: { userId: 'u1' } };
      const artistsRes = createResponse();
      controller.searchArtists(artistsReq, artistsRes, jest.fn());
      await flush();
      expect(mockSearchArtistsService).toHaveBeenCalledWith('art');
      expect(artistsRes.statusCode).toBe(200);
      expect(artistsRes.body).toEqual({ total: 1, results: [{ username: 'Artist' }] });
   });

   it('creates an album and returns the created payload', async () => {
      mockCreateAlbumService.mockResolvedValue({ _id: 'album_1' });
      const req = { body: { title: 'Album', musics: ['s1'] }, user: { userId: 'u1' } };
      const res = createResponse();

      controller.createAlbum(req, res, jest.fn());
      await flush();

      expect(mockCreateAlbumService).toHaveBeenCalledWith({ title: 'Album', musics: ['s1'], userId: 'u1', cover: undefined });
      expect(res.statusCode).toBe(201);
      expect(res.body).toEqual({ message: 'Album created successfully', album: { _id: 'album_1' } });
   });

   it('returns paginated songs and albums lists', async () => {
      mockGetAllSongsService.mockResolvedValue({ songs: [{ title: 'Song' }], pagination: { totalItems: 1, currentPage: 1, totalPages: 1 } });
      mockGetAllAlbumsService.mockResolvedValue({ albums: [{ title: 'Album' }], pagination: { totalItems: 1, currentPage: 1, totalPages: 1 } });

      const songsRes = createResponse();
      controller.getAllSongs({ query: { page: '1', limit: '10' } }, songsRes, jest.fn());
      await flush();
      expect(songsRes.statusCode).toBe(200);
      expect(songsRes.body).toEqual({ message: 'Songs fetched successfully', songs: { songs: [{ title: 'Song' }], pagination: { totalItems: 1, currentPage: 1, totalPages: 1 } } });

      const albumsRes = createResponse();
      controller.getAllAlbums({ query: { page: '2', limit: '5' } }, albumsRes, jest.fn());
      await flush();
      expect(albumsRes.statusCode).toBe(200);
      expect(albumsRes.body).toEqual({ message: 'Albums fetched successfully', albums: { albums: [{ title: 'Album' }], pagination: { totalItems: 1, currentPage: 1, totalPages: 1 } } });
   });

   it('returns an album by id and the trending/history endpoints', async () => {
      mockGetAlbumByIdService.mockResolvedValue({ title: 'Album' });
      mockGetTrendingSongsService.mockResolvedValue([{ title: 'Trending' }]);
      mockGetUserHistoryService.mockResolvedValue([{ title: 'History' }]);

      const albumRes = createResponse();
      const viewer = { userId: 'u1', role: 'user' };
      controller.getAlbumById({ params: { albumId: 'album_1' }, user: viewer }, albumRes, jest.fn());
      await flush();
      expect(mockGetAlbumByIdService).toHaveBeenCalledWith('album_1', viewer);
      expect(albumRes.statusCode).toBe(200);
      expect(albumRes.body).toEqual({ message: 'Album fetched successfully', album: { title: 'Album' } });

      const trendingRes = createResponse();
      controller.getTrendingSongs({}, trendingRes, jest.fn());
      await flush();
      expect(trendingRes.statusCode).toBe(200);
      expect(trendingRes.body).toEqual({ total: 1, songs: [{ title: 'Trending' }] });

      const historyRes = createResponse();
      controller.getUserHistory({ user: { userId: 'u1' } }, historyRes, jest.fn());
      await flush();
      expect(mockGetUserHistoryService).toHaveBeenCalledWith('u1');
      expect(historyRes.statusCode).toBe(200);
      expect(historyRes.body).toEqual({ total: 1, history: [{ title: 'History' }] });
   });

   it('normalizes artist songs by removing placeholder titles and obvious duplicates', async () => {
      const chain = {
         populate: jest.fn().mockReturnThis(),
         sort: jest.fn().mockReturnThis(),
         limit: jest.fn().mockReturnThis(),
         lean: jest.fn().mockResolvedValue([
            { _id: 's1', title: 'song', artist: { _id: 'a1', username: 'Artist One' } },
            { _id: 's2', title: 'Astronaut In The Ocean (Lyrics) - Masked Wolf', artist: { _id: 'a1', username: 'Artist One' } },
            { _id: 's3', title: 'Astronaut In The Ocean (Lyrics)  Masked Wolf', artist: { _id: 'a1', username: 'Artist One' } },
            { _id: 's4', title: 'Real Track', artist: 'a1' }
         ])
      };
      mockMusicModelFind.mockReturnValue(chain);

      const req = { params: { artistId: 'a1' } };
      const res = createResponse();

      await controller.getSongsByArtist(req, res, jest.fn());

      expect(res.statusCode).toBe(200);
      expect(res.body.songs).toEqual([
         expect.objectContaining({ _id: 's2', title: 'Astronaut In The Ocean (Lyrics) - Masked Wolf', artistName: 'Artist One' }),
         expect.objectContaining({ _id: 's4', title: 'Real Track', artistName: 'Unknown artist' })
      ]);
   });

   it('names the singer of each song, also when the account has another name', async () => {
      const artist = { _id: 'a1', username: ' Musopen ' };
      mockMusicModelFind.mockReturnValue({
         populate: jest.fn().mockReturnThis(),
         sort: jest.fn().mockReturnThis(),
         limit: jest.fn().mockReturnThis(),
         lean: jest.fn().mockResolvedValue([
            { _id: 's1', title: 'Minute Waltz', artistName: 'Chopin,  Olga Gurevich', artist },
            { _id: 's2', title: 'Nocturne', artistName: '', artist }
         ])
      });
      const res = createResponse();

      await controller.getSongsByArtist({ params: { artistId: 'a1' } }, res, jest.fn());

      expect(res.body.songs.map((song) => [song.title, song.artistName, song.artist.username])).toEqual([
         ['Minute Waltz', 'Chopin, Olga Gurevich', 'Musopen'],
         ['Nocturne', 'Musopen', 'Musopen']
      ]);
   });

   it('sends the player to a signed link that nobody may cache', async () => {
      const res = createResponse();

      controller.streamSong({ song: { _id: 'song_1', filePath: '/songs/one.mp3' } }, res, jest.fn());
      await flush();

      expect(res.statusCode).toBe(302);
      expect(res.headers).toEqual({
         'Cache-Control': 'no-store',
         Location: 'https://ik.imagekit.io/test/songs/one.mp3?ik-s=signature'
      });
   });

   it.each([['jest-agent', 'jest-agent'], [undefined, '']])('records a download (browser %s) and answers with a signed link', async (header, userAgent) => {
      const req = { user: { userId: 'u1' }, ip: '127.0.0.1', get: jest.fn(() => header), song: { _id: 'song_1', filePath: '/songs/one.mp3' } };
      const res = createResponse();

      controller.downloadSong(req, res, jest.fn());
      await flush();

      expect(mockRecordDownload).toHaveBeenCalledWith({ user: req.user, songId: 'song_1', ipAddress: '127.0.0.1', userAgent });
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ success: true, url: 'https://ik.imagekit.io/test/songs/one.mp3?ik-s=signature' });
   });

   it('gives no link when the download is not allowed', async () => {
      mockRecordDownload.mockRejectedValueOnce(new Error('Download limit reached'));
      const req = { user: { userId: 'u1' }, ip: '127.0.0.1', get: jest.fn(), song: { _id: 'song_1', filePath: '/songs/one.mp3' } };
      const res = createResponse();
      const next = jest.fn();

      controller.downloadSong(req, res, next);
      await flush();

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: 'Download limit reached' }));
      expect(res.json).not.toHaveBeenCalled();
      expect(mockGetSignedFileUrl).not.toHaveBeenCalled();
   });

   it('defaults page and limit when no query params are provided', async () => {
      mockGetAllSongsService.mockResolvedValue({ songs: [], pagination: { totalItems: 0, currentPage: 1, totalPages: 0 } });
      mockGetAllAlbumsService.mockResolvedValue({ albums: [], pagination: { totalItems: 0, currentPage: 1, totalPages: 0 } });

      const songsRes = createResponse();
      controller.getAllSongs({ query: {} }, songsRes, jest.fn());
      await flush();
      expect(songsRes.statusCode).toBe(200);
      expect(songsRes.body.songs.pagination.currentPage).toBe(1);

      const albumsRes = createResponse();
      controller.getAllAlbums({ query: {} }, albumsRes, jest.fn());
      await flush();
      expect(albumsRes.statusCode).toBe(200);
      expect(albumsRes.body.albums.pagination.currentPage).toBe(1);
   });

   it('returns user download history and forwards missing song errors to next', async () => {
      mockGetUserDownloads.mockResolvedValue([{ _id: 'd1' }]);
      const req = { user: { userId: 'u1' } };
      const res = createResponse();
      controller.getMyDownloads(req, res, jest.fn());
      await flush();
      expect(mockGetUserDownloads).toHaveBeenCalledWith('u1');
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ total: 1, downloads: [{ _id: 'd1' }] });

      const next = jest.fn();
      const badReq = { song: null };
      const badRes = createResponse();
      controller.streamSong(badReq, badRes, next);
      await flush();
      expect(next).toHaveBeenCalled();
   });

   it('returns a 400 error when creating a song without an audio file', async () => {
      const req = { body: { title: 'Song' }, user: { userId: 'u1' } };
      const res = createResponse();
      const next = jest.fn();

      controller.createSong(req, res, next);
      await flush();

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400, message: 'Audio file is required' }));
   });

   it('returns a 400 error when search query is missing for songs and artists', async () => {
      const songsReq = { query: {} };
      const songsRes = createResponse();
      const songsNext = jest.fn();
      controller.searchSongs(songsReq, songsRes, songsNext);
      await flush();
      expect(songsNext).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400, message: 'Search query required' }));

      const artistsReq = { query: {} };
      const artistsRes = createResponse();
      const artistsNext = jest.fn();
      controller.searchArtists(artistsReq, artistsRes, artistsNext);
      await flush();
      expect(artistsNext).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400, message: 'Search query required' }));
   });

});
