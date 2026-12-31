const crypto = require('crypto');
const limits = require('../config/limits');
const logger = require('../config/logger');
const { getPlans } = require('../config/plans');
const { toDemoName } = require('../utils/demoName');
const { generateAccessToken } = require('../utils/token');
const { createTokenFamily } = require('../utils/tokenStore');
const { listDemoFolders, deleteDemoFolder } = require('./storage.service');
const User = require('../models/user.model');
const Music = require('../models/music.model');
const Album = require('../models/album.model');
const Playlist = require('../models/playlist.model');
const Queue = require('../models/queue.model');
const Like = require('../models/like.model');
const History = require('../models/history.model');
const Download = require('../models/download.model');
const DownloadLog = require('../models/downloadLog.model');
const Notification = require('../models/notification.model');
const RefreshToken = require('../models/refreshToken.model');

/**
 * "Try the demo": a visitor looks around without signing up.
 *
 * Everybody gets an account of their own. Queue, playlists and likes are
 * stored per user, so in one shared account two visitors would change the
 * music of each other.
 */

// Everything a demo user can leave behind, and the field with the user ID.
const OWN_DATA = [
  [Music, 'artist'],
  [Album, 'artist'],
  [Playlist, 'user'],
  [Queue, 'user'],
  [Like, 'user'],
  [History, 'user'],
  [Download, 'user'],
  [DownloadLog, 'user'],
  [Notification, 'recipientId'],
  [RefreshToken, 'userId']
];

const MAX_REMOVED_AT_ONCE = 50;
// The new visitor waits while ImageKit deletes the files.
const MAX_WITH_FILES_AT_ONCE = 5;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// ImageKit is only asked for accounts that uploaded something. A song that was
// deleted in the app counts too, its file is still there.
const findAccountsWithFiles = async (ids) => {
  const found = await Promise.all([
    User.distinct('_id', { _id: { $in: ids }, avatar: { $ne: '' } }),
    Music.distinct('artist', { artist: { $in: ids } }),
    Album.distinct('artist', { artist: { $in: ids }, coverUrl: { $ne: '' } }),
    Playlist.distinct('user', { user: { $in: ids }, coverUrl: { $ne: '' } })
  ]);
  return new Set(found.flat().map(String));
};

// A few of the user IDs, beginning anywhere. A folder that cannot be deleted
// comes back at every start and must not block the others.
const pickSome = (ids) => {
  const start = Math.floor(Math.random() * ids.length);
  return [...ids.slice(start), ...ids.slice(0, start)].slice(0, MAX_WITH_FILES_AT_ONCE);
};

const removeFiles = async (id) => {
  try {
    await deleteDemoFolder(id);
    return true;
  } catch (err) {
    logger.error({ err, userId: id }, 'The files of a demo account could not be deleted');
    return false;
  }
};

const removeData = (ids) => Promise.all(
  OWN_DATA.map(([Model, field]) => Model.deleteMany({ [field]: { $in: ids } }))
);

// The accounts go last. If something fails, the next start finds them again.
const removeAccounts = async (ids) => {
  await removeData(ids);
  await User.deleteMany({ _id: { $in: ids }, isDemo: true });
};

// Folders without an account, for example of an upload that ended after its
// account was deleted.
const findLeftovers = async () => {
  // A second copy of the app can use the same ImageKit with a database of its
  // own. Its visitors are not in ours, so the age has to protect them: at least
  // the 7 days of the live site, also where the demo ends earlier.
  const endOfLife = Date.now() - Math.max(limits.demoLifetimeMs, WEEK_MS);
  const ids = (await listDemoFolders())
    // Without a date the folder stays.
    .filter(({ createdAt }) => Date.parse(createdAt) < endOfLife)
    .map(({ name }) => name)
    // "/demo/" and an empty name would be the folder of everybody. Capital
    // letters would find the data of another account.
    .filter((name) => /^[0-9a-f]{24}$/.test(name));

  const accounts = new Set((await User.distinct('_id', { _id: { $in: ids } })).map(String));
  return ids.filter((id) => !accounts.has(id));
};

const removeLeftovers = async () => {
  try {
    await Promise.all(pickSome(await findLeftovers()).map(async (id) => {
      // The folder goes last, because nothing else tells of this account.
      await removeData([id]);
      await removeFiles(id);
    }));
  } catch (err) {
    logger.error({ err }, 'The leftover files of old demo accounts could not be deleted');
  }
};

const removeOldDemoAccounts = async () => {
  // All of them and not only the oldest: those whose files cannot be deleted
  // would be in front for ever.
  const accounts = await User.find({ isDemo: true }).sort({ createdAt: 1 }).select('createdAt').lean();

  const endOfLife = Date.now() - limits.demoLifetimeMs;
  const tooMany = accounts.length - limits.demoMaxAccounts + 1; // + 1: room for the new one
  const old = accounts
    .filter((user, index) => user.createdAt.getTime() < endOfLife || index < tooMany)
    .map((user) => String(user._id));
  if (!old.length) return;

  const withFiles = await findAccountsWithFiles(old);
  await Promise.all(pickSome([...withFiles]).map(async (id) => {
    // The files go first, because only the data tells that there are any.
    if (await removeFiles(id)) await removeAccounts([id]);
  }));
  await removeAccounts(old.filter((id) => !withFiles.has(id)).slice(0, MAX_REMOVED_AT_ONCE));

  await removeLeftovers();
};

const createDemoUser = () => {
  const username = toDemoName(crypto.randomBytes(4).toString('hex'));
  const bestPlan = Object.values(getPlans()).reduce(
    (best, plan) => ((plan.level ?? 0) > best.level ? plan : best)
  );

  return User.create({
    username,
    // ".invalid" is reserved, so this can never be the address of a person.
    email: `${username}@demo.invalid`,
    isDemo: true,
    isEmailVerified: true,
    lastLoginAt: new Date(),
    // Never 'admin': the admin area only plays a show for a demo account, see
    // demoAdmin.routes.js.
    role: 'artist',
    artistVerification: { status: 'approved', isVerified: true },
    subscription: {
      plan: bestPlan.key,
      billingInterval: 'monthly',
      status: 'active',
      // No end. With a date the visitor would see locks as soon as it is over.
      expiresAt: null
    }
  });
};

// Without this the library and the home page of a new account are empty. With
// songs nobody knows it looks like a test account.
const addDemoContent = async (userId) => {
  const popular = await Music
    .find({ status: 'active', visibility: 'public', isDeleted: false })
    .sort(Music.KNOWN_FIRST)
    .limit(10)
    .select('_id')
    .lean();
  if (!popular.length) return;

  const songs = popular.map((song) => song._id);
  const half = Math.ceil(songs.length / 2);
  const halfHourMs = 30 * 60 * 1000;

  await Promise.all([
    Playlist.insertMany([
      { user: userId, title: 'Weekend mix', isPublic: false, songs: songs.slice(0, half) },
      { user: userId, title: 'For the evening', isPublic: false, songs: songs.slice(half) }
    ]),
    Like.insertMany(songs.slice(0, 4).map((song) => ({ user: userId, song }))),
    History.insertMany(songs.slice(0, 6).map((song, index) => ({
      user: userId,
      song,
      playedAt: new Date(Date.now() - (index + 1) * halfHourMs)
    })))
  ]);
};

const startDemoService = async () => {
  await removeOldDemoAccounts();

  const user = await createDemoUser();
  await addDemoContent(user._id);

  const { raw: refreshToken } = await createTokenFamily(user._id);
  const accessToken = generateAccessToken({
    userId: user._id,
    role: user.role,
    tokenVersion: user.tokenVersion
  });

  return { accessToken, refreshToken, user };
};

module.exports = { startDemoService, removeOldDemoAccounts };
