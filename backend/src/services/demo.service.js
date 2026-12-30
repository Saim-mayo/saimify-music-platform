const crypto = require('crypto');
const limits = require('../config/limits');
const { getPlans } = require('../config/plans');
const { generateAccessToken } = require('../utils/token');
const { createTokenFamily } = require('../utils/tokenStore');
const User = require('../models/user.model');
const Music = require('../models/music.model');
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

const removeOldDemoAccounts = async () => {
  const [oldest, count] = await Promise.all([
    User.find({ isDemo: true }).sort({ createdAt: 1 }).limit(MAX_REMOVED_AT_ONCE).select('createdAt').lean(),
    User.countDocuments({ isDemo: true })
  ]);

  const endOfLife = Date.now() - limits.demoLifetimeMs;
  const tooMany = count - limits.demoMaxAccounts + 1; // + 1: room for the new one
  const ids = oldest
    .filter((user, index) => user.createdAt.getTime() < endOfLife || index < tooMany)
    .map((user) => user._id);
  if (!ids.length) return;

  await Promise.all(OWN_DATA.map(([Model, field]) => Model.deleteMany({ [field]: { $in: ids } })));
  // The accounts go last. If something above fails, the next start finds
  // them again.
  await User.deleteMany({ _id: { $in: ids }, isDemo: true });
};

const createDemoUser = () => {
  const username = `demo_${crypto.randomBytes(4).toString('hex')}`;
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
    subscription: {
      plan: bestPlan.key,
      billingInterval: 'monthly',
      status: 'active',
      expiresAt: new Date(Date.now() + limits.demoLifetimeMs)
    }
  });
};

// Without this the library and the home page of a new account are empty.
const addDemoContent = async (userId) => {
  const popular = await Music
    .find({ status: 'active', visibility: 'public', isDeleted: false })
    .sort({ playCount: -1, _id: 1 })
    .limit(10)
    .select('_id')
    .lean();
  if (!popular.length) return;

  const songs = popular.map((song) => song._id);
  const half = Math.ceil(songs.length / 2);
  const halfHourMs = 30 * 60 * 1000;

  await Promise.all([
    Playlist.insertMany([
      { user: userId, title: 'Weekend mix', songs: songs.slice(0, half) },
      { user: userId, title: 'For the evening', songs: songs.slice(half) }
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
