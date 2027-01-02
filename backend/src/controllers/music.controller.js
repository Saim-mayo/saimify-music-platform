const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/appError');
const musicModel = require('../models/music.model');
const {
   createSongService,
   updateSongService,
   deleteSongService,
   playSongService,
   searchSongsService,
   searchArtistsService,
   createAlbumService,
   updateAlbumService,
   deleteAlbumService,
   getAllSongsService,
   getAllAlbumsService,
   getMySongsService,
   getMyAlbumsService,
   getAlbumByIdService,
   getTrendingSongsService,
   getUserHistoryService
} = require('../services/music.service');

const { getSignedFileUrl } = require('../services/storage.service');
const { createNotification } = require('../services/notification.service');
const { canSeePrivateContent } = require('../utils/accessControl');
const { getUserAgent } = require('../utils/userAgent');
const {
   recordDownload,
   getUserDownloads

} = require('../services/download.service');
// =====================================
// 🎵 CREATE SONG
// =====================================
const createSong = asyncHandler(async (req, res) => {

   const audioFile = req.files?.music?.[0];
   const coverFile = req.files?.cover?.[0];

   if (!audioFile) {
      throw new AppError('Audio file is required', 400);
   }

   const music = await createSongService({
      title: req.body.title,
      file: audioFile,
      userId: req.user.userId,
      cover: coverFile,
      status: req.body.status,
      visibility: req.body.visibility,
      premiumOnly: req.body.premiumOnly,
      allowDownload: req.body.allowDownload,
      genre: req.body.genre
   });

   // Notify the uploading artist about their upload
   await createNotification({
      userId: req.user.userId,
      type: 'song_uploaded',
      title: 'Song uploaded',
      message: `Your song "${music.title || 'Untitled'}" has been uploaded and is ${music.status}.`,
      data: { songId: music._id, status: music.status }
   });

   return res.status(201).json({
      message: 'Music created successfully',
      music
   });
});

// =====================================
// 🛠 UPDATE SONG
// =====================================
const updateSong = asyncHandler(async (req, res) => {
   const coverFile = req.files?.cover?.[0];

   const music = await updateSongService({
      songId: req.params.songId,
      userId: req.user.userId,
      role: req.user.role,
      title: req.body.title,
      visibility: req.body.visibility,
      premiumOnly: req.body.premiumOnly,
      allowDownload: req.body.allowDownload,
      genre: req.body.genre,
      cover: coverFile
   });

   return res.status(200).json({
      message: 'Music updated successfully',
      music
   });
});

// =====================================
// 🗑 DELETE SONG
// =====================================
const deleteSong = asyncHandler(async (req, res) => {
   await deleteSongService({
      songId: req.params.songId,
      userId: req.user.userId,
      role: req.user.role
   });

   return res.status(200).json({
      message: 'Music deleted successfully'
   });
});

// =====================================
// ▶ PLAY SONG
// =====================================
const playSong = asyncHandler(async (req, res) => {

   const song = await playSongService({
      songId: req.params.songId,
      userId: req.user.userId
   });

   return res.status(200).json({
      message: 'Song played',
      playCount: song.playCount
   });
});

// =====================================
// 🎧 STREAM SONG
// =====================================
const streamSong = asyncHandler(async (req, res) => {
   // The answer is only a link, and it belongs to this user and this hour.
   res.set('Cache-Control', 'no-store');
   return res.redirect(302, getSignedFileUrl(req.song.filePath));
});

// Authorize a stream before a native audio element requests its bytes.
const canStreamSong = asyncHandler(async (req, res) => {
   return res.status(200).json({ allowed: true });
});

// =====================================
// 📥 DOWNLOAD SONG
// =====================================
const downloadSong = asyncHandler(async (req, res) => {

   await recordDownload({

      user: req.user,

      songId: req.song._id,

      ipAddress: req.ip,

      userAgent: getUserAgent(req)

   });

   return res.status(200).json({
      success: true,
      url: getSignedFileUrl(req.song.filePath)
   });

});

// =====================================
// 🔍 SEARCH SONGS
// =====================================
const searchSongs = asyncHandler(async (req, res) => {

   const query = (req.query.q || '').trim();
   const genre = (req.query.genre || '').trim();

   if (!query) {
      throw new AppError('Search query required', 400);
   }

   const songs = genre
      ? await searchSongsService(query, genre)
      : await searchSongsService(query);

   return res.status(200).json({
      total: songs.length,
      results: songs
   });
});

// =====================================
// 👤 SEARCH ARTISTS
// =====================================
const searchArtists = asyncHandler(async (req, res) => {

   const query = (req.query.q || '').trim();

   if (!query) {
      throw new AppError('Search query required', 400);
   }

   const artists = await searchArtistsService(query);

   return res.status(200).json({
      total: artists.length,
      results: artists
   });
});

// =====================================
// 💿 CREATE ALBUM
// =====================================
const createAlbum = asyncHandler(async (req, res) => {

   let musics = req.body.musics;
   if (typeof musics === 'string') {
      try {
         const parsed = JSON.parse(musics);
         musics = parsed;
      } catch {
         musics = musics.split(',').map((item) => item.trim()).filter(Boolean);
      }
   }

   if (!Array.isArray(musics)) {
      musics = [musics].filter(Boolean);
   }

   const coverFile = req.files?.cover?.[0] || req.file;

   const album = await createAlbumService({
      title: req.body.title,
      musics,
      userId: req.user.userId,
      cover: coverFile,
      status: req.body.status,
      visibility: req.body.visibility,
      genre: req.body.genre
   });

   // Notify the artist about the new album
   await createNotification({
      userId: req.user.userId,
      type: 'album_created',
      title: 'Album created',
      message: `Your album "${album.title || 'Untitled'}" has been created and is ${album.status}.`,
      data: { albumId: album._id, status: album.status }
   });

   return res.status(201).json({
      message: 'Album created successfully',
      album
   });
});

// =====================================
// 🛠 UPDATE ALBUM
// =====================================
const updateAlbum = asyncHandler(async (req, res) => {
   const coverFile = req.files?.cover?.[0];

   const album = await updateAlbumService({
      albumId: req.params.albumId,
      userId: req.user.userId,
      role: req.user.role,
      title: req.body.title,
      visibility: req.body.visibility,
      genre: req.body.genre,
      cover: coverFile
   });

   return res.status(200).json({
      message: 'Album updated successfully',
      album
   });
});

// =====================================
// 🗑 DELETE ALBUM
// =====================================
const deleteAlbum = asyncHandler(async (req, res) => {
   await deleteAlbumService({
      albumId: req.params.albumId,
      userId: req.user.userId,
      role: req.user.role
   });

   return res.status(200).json({
      message: 'Album deleted successfully'
   });
});

// =====================================
// 📀 SONGS BY ARTIST
// =====================================
const oneLine = (name) => (name || '').replace(/\s+/g, ' ').trim() || 'Unknown artist';

// "Tum Hi Ho" and "tum hi-ho" are one song. The letters of every language count, and signs when there is nothing else.
// "é" can be stored as one sign or as two, and the sign that makes an emoji coloured is no letter.
const wordsOf = (name) => name.normalize('NFC').toLowerCase()
   .replace(/(?:[^\p{L}\p{M}\p{N}]|\p{Variation_Selector})+/gu, ' ').trim() || name;

const getSongsByArtist = asyncHandler(async (req, res) => {

   const { artistId } = req.params;

   const songs = await musicModel
      .find({
         artist: artistId,
         status: 'active',
         isDeleted: false,
         deletedAt: null,
         ...(canSeePrivateContent(req.user, artistId)
            ? {}
            : { visibility: { $nin: ['private', 'unlisted'] } })
      })
      .populate('artist', 'username avatar')
      .sort({ createdAt: -1 })
      .limit(24)
      .lean();

   const normalizedSongs = songs
      .map((song) => {
         const artistDoc = song.artist && typeof song.artist === 'object' ? song.artist : null;
         const accountName = oneLine(artistDoc?.username || artistDoc?.name);
         const title = typeof song.title === 'string' ? song.title.trim() : '';
         const normalizedTitle = title.replace(/\s+/g, ' ').trim();
         const placeholderTitle = normalizedTitle.toLowerCase() === 'song';

         return {
            ...song,
            title: normalizedTitle || null,
            artist: artistDoc
               ? {
                    ...artistDoc,
                    username: accountName,
                    name: accountName,
                 }
               : null,
            // Who sings. That can be somebody else than the account, and every other list says it too.
            artistName: oneLine(song.artistName || accountName),
            artistId: artistDoc?._id || song.artist || null,
            isPlaceholderTitle: placeholderTitle,
         };
      })
      .filter((song) => song.title && !song.isPlaceholderTitle);

   const seen = new Set();
   const dedupedSongs = normalizedSongs.filter((song) => {
      const key = `${wordsOf(song.title)}::${wordsOf(song.artistName)}`;
      if (seen.has(key)) {
         return false;
      }
      seen.add(key);
      return true;
   });

   return res.status(200).json({
      message: 'Artist songs fetched successfully',
      songs: dedupedSongs
   });
});

// =====================================
// 📀 ALL SONGS
// =====================================
const getAllSongs = asyncHandler(async (req, res) => {

   const result = await getAllSongsService({
      page: parseInt(req.query.page, 10) || 1,
      limit: parseInt(req.query.limit, 10) || 10,
      source: req.query.source
   });

   return res.status(200).json({
      message: 'Songs fetched successfully',
      songs: {
         songs: result.songs,
         pagination: result.pagination
      }
   });
});

// =====================================
// 📀 ALL ALBUMS
// =====================================
const getAllAlbums = asyncHandler(async (req, res) => {

   const result = await getAllAlbumsService({
      page: parseInt(req.query.page, 10) || 1,
      limit: parseInt(req.query.limit, 10) || 10
   });

   return res.status(200).json({
      message: 'Albums fetched successfully',
      albums: {
         albums: result.albums,
         pagination: result.pagination
      }
   });
});

// =====================================
// 📀 ALBUM BY ID
// =====================================
const getAlbumById = asyncHandler(async (req, res) => {

   const album = await getAlbumByIdService(req.params.albumId, req.user);

   return res.status(200).json({
      message: 'Album fetched successfully',
      album
   });
});

// =====================================
// 🔥 TRENDING SONGS
// =====================================
const getTrendingSongs = asyncHandler(async (req, res) => {

   const songs = await getTrendingSongsService();

   return res.status(200).json({
      total: songs.length,
      songs
   });
});

// =====================================
// 📜 USER HISTORY
// =====================================
const getUserHistory = asyncHandler(async (req, res) => {

   const history = await getUserHistoryService(req.user.userId);

   return res.status(200).json({
      total: history.length,
      history
   });
});

// =====================================
// 📀 MY SONGS
// =====================================
const getMySongs = asyncHandler(async (req, res) => {

   const songs = await getMySongsService({
      userId: req.user.userId,
      page: parseInt(req.query.page, 10) || 1,
      limit: parseInt(req.query.limit, 10) || 20
   });

   return res.status(200).json({
      message: 'Artist songs fetched successfully',
      songs: songs.songs,
      pagination: songs.pagination
   });
});

// =====================================
// 📀 MY ALBUMS
// =====================================
const getMyAlbums = asyncHandler(async (req, res) => {

   const albums = await getMyAlbumsService({
      userId: req.user.userId,
      page: parseInt(req.query.page, 10) || 1,
      limit: parseInt(req.query.limit, 10) || 20
   });

   return res.status(200).json({
      message: 'Artist albums fetched successfully',
      albums: albums.albums,
      pagination: albums.pagination
   });
});

// =====================================
// 📥 USER DOWNLOAD HISTORY
// =====================================
const getMyDownloads = asyncHandler(async (req, res) => {

   const downloads = await getUserDownloads(req.user.userId);

   return res.status(200).json({

      total: downloads.length,

      downloads

   });

});
// =====================================
// EXPORTS
// =====================================
module.exports = {
   createSong,
   playSong,
   streamSong,
   canStreamSong,
   downloadSong,
   searchSongs,
   searchArtists,
   createAlbum,
   updateSong,
   deleteSong,
   updateAlbum,
   deleteAlbum,
   getSongsByArtist,
   getAllSongs,
   getAllAlbums,
   getMySongs,
   getMyAlbums,
   getAlbumById,
   getTrendingSongs,
   getUserHistory,
   getMyDownloads
};