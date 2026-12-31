const { getPlans } = require('../config/plans');
const User = require('../models/user.model');
const Music = require('../models/music.model');
const Album = require('../models/album.model');

/**
 * What a demo account sees in the admin area. The answers have the shape of
 * admin.controller.js, so the same pages show them.
 *
 * The people, their playlists and the actions are invented. Only the songs and
 * albums are real, and only those that every visitor of the site can see.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(Date.now() - days * DAY_MS);

// Has the form of a database ID, but no document has it.
const inventId = (number) => String(number).padStart(24, 'd');

// Newest first. "joined" is in days ago. The space in every name is on purpose:
// neither the sign-up nor Google gives anybody such a name, so nobody reads here
// that he was banned.
const PEOPLE = [
   { joined: 1, username: 'Zoya Malik' },
   { joined: 6, username: 'Arjun Nair', plan: 'basic', interval: 'monthly', artist: 'pending' },
   { joined: 13, username: 'Emma Wilson', plan: 'pro', interval: 'monthly', status: 'trialing' },
   { joined: 27, username: 'Hamza Sheikh', status: 'canceled', artist: 'pending' },
   { joined: 41, username: 'Music Deals 99', isBanned: true },
   { joined: 58, username: 'Priya Sharma', role: 'artist', plan: 'max', interval: 'yearly', artist: 'approved' },
   { joined: 90, username: 'Carlos Vega', status: 'canceled' },
   { joined: 133, username: 'Ayesha Khan', role: 'artist', plan: 'pro', interval: 'monthly', artist: 'approved' },
   { joined: 171, username: 'Rohan Mehta', plan: 'basic', interval: 'monthly', status: 'past_due' },
   { joined: 214, username: 'Lena Fischer', plan: 'pro', interval: 'yearly' },
   { joined: 290, username: 'Bilal Ahmed', role: 'artist', artist: 'approved' },
   { joined: 365, username: 'Sana Admin', role: 'admin' }
];

const getPeople = () => PEOPLE.map((person, index) => {
   const { username, role = 'user', artist = 'none', plan = 'free', interval = null, isBanned = false } = person;
   const isPaid = plan !== 'free';

   return {
      _id: inventId(index + 1),
      username,
      // example.com is reserved, so nobody has this address.
      email: `${username.toLowerCase().replaceAll(' ', '.')}@example.com`,
      role,
      isBanned,
      artistVerification: { status: artist },
      subscription: {
         plan,
         billingInterval: interval,
         status: person.status ?? (isPaid ? 'active' : 'free'),
         stripeSubscriptionId: isPaid ? `sub_demo_${index + 1}` : null
      },
      createdAt: daysAgo(person.joined)
   };
});

// Newest first. The names are those from the list above.
const ACTIONS = [
   { days: 0.2, action: 'cancel_subscription', username: 'Carlos Vega', metadata: { stripeStatus: 'canceled' } },
   { days: 2, action: 'ban_user', username: 'Music Deals 99', metadata: { reason: 'Advertising in playlist titles' } },
   { days: 5, action: 'unban_user', username: 'Rohan Mehta' },
   { days: 6, action: 'ban_user', username: 'Rohan Mehta', metadata: { reason: 'One account for many people' } },
   { days: 18, action: 'cancel_subscription', username: 'Hamza Sheikh', metadata: { stripeStatus: 'canceled' } },
   { days: 35, action: 'unban_user', username: 'Bilal Ahmed' },
   { days: 37, action: 'ban_user', username: 'Bilal Ahmed', metadata: { reason: 'Songs of another artist' } },
   { days: 80, action: 'unban_user', username: 'Lena Fischer' },
   { days: 81, action: 'ban_user', username: 'Lena Fischer', metadata: { reason: 'Unusual logins' } }
];

// Newest first. The plan stands in the list above.
const PAYMENTS = [
   { days: 1, username: 'Rohan Mehta', status: 'failed' },
   { days: 5.9, username: 'Arjun Nair' },
   { days: 13, username: 'Ayesha Khan' },
   { days: 28, username: 'Priya Sharma' },
   { days: 31, username: 'Rohan Mehta' },
   { days: 34, username: 'Lena Fischer' },
   { days: 43, username: 'Ayesha Khan' },
   { days: 61, username: 'Rohan Mehta' },
   { days: 73, username: 'Ayesha Khan' }
];

const PLAYLISTS = [
   { days: 3, title: 'Late night drive', username: 'Emma Wilson' },
   { days: 22, title: 'Songs for the rain', username: 'Ayesha Khan' },
   { days: 64, title: 'Family wedding', username: 'Rohan Mehta' }
];

const readSearch = (query) => String(query.search ?? '').trim().toLowerCase();

const readPage = (query) => ({
   page: Math.max(parseInt(query.page) || 1, 1),
   limit: Math.max(parseInt(query.limit) || 20, 1)
});

const describePages = ({ page, limit }, total) => ({
   totalItems: total,
   currentPage: page,
   totalPages: Math.ceil(total / limit)
});

// One page of an invented list.
const cutPage = (list, query) => {
   const { page, limit } = readPage(query);
   return {
      pagination: describePages({ page, limit }, list.length),
      items: list.slice((page - 1) * limit, page * limit)
   };
};

const listUsers = (query) => {
   const search = readSearch(query);
   const people = getPeople().filter((person) => (
      `${person.username} ${person.email}`.toLowerCase().includes(search)
      && (!query.role || person.role === query.role)
      && (!['true', 'false'].includes(query.isBanned) || String(person.isBanned) === query.isBanned)
   ));

   const { pagination, items } = cutPage(people, query);
   return { pagination, users: items };
};

const listPendingArtists = (query) => {
   const people = getPeople().filter((person) => person.artistVerification.status === 'pending');

   const { pagination, items } = cutPage(people, query);
   return { pagination, artists: items };
};

const listActions = (query) => {
   const people = getPeople();
   const admin = people.find((person) => person.role === 'admin');

   const actions = ACTIONS.map(({ days, action, username, metadata = null }, index) => ({
      _id: inventId(101 + index),
      adminId: admin._id,
      adminUsername: admin.username,
      action,
      targetUserId: people.find((person) => person.username === username)._id,
      targetUsername: username,
      metadata,
      createdAt: daysAgo(days)
   }));

   const { pagination, items } = cutPage(actions, query);
   return { pagination, logs: items };
};

const listPayments = (query) => {
   const people = getPeople();
   const plans = getPlans();

   const payments = PAYMENTS.map(({ days, username, status = 'paid' }, index) => {
      const { _id, email, subscription } = people.find((person) => person.username === username);
      const { plan, billingInterval } = subscription;
      const price = plans[plan]?.prices?.find(({ interval }) => interval === billingInterval);

      return {
         _id: inventId(301 + index),
         user: { _id, username, email },
         plan,
         billingInterval,
         amount: price?.amount ?? 999,
         currency: price?.currency ?? 'usd',
         status,
         createdAt: daysAgo(days)
      };
   });

   const { pagination, items } = cutPage(payments, query);
   return { pagination, payments: items };
};

const PUBLIC = { status: 'active', visibility: 'public', isDeleted: false, deletedAt: null };

// One page of the public songs or albums, found by title or artist.
const findPublic = async (Model, query, populateMore = []) => {
   const { page, limit } = readPage(query);
   const search = readSearch(query);
   const filter = { ...PUBLIC };

   if (search) {
      const text = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      const artists = await User.distinct('_id', { username: text });
      filter.$or = [{ title: text }, { artist: { $in: artists } }];
   }

   const [items, total] = await Promise.all([
      Model.find(filter)
         .populate([{ path: 'artist', select: 'username avatar' }, ...populateMore])
         .sort({ createdAt: -1, _id: -1 })
         .skip((page - 1) * limit)
         .limit(limit)
         .lean(),
      Model.countDocuments(filter)
   ]);

   return { pagination: describePages({ page, limit }, total), items };
};

const listSongs = async (query) => {
   const { pagination, items } = await findPublic(Music, query);
   return { pagination, songs: items };
};

const listAlbums = async (query) => {
   const publicSongs = { path: 'musics', select: 'title coverUrl', match: PUBLIC };

   const { pagination, items } = await findPublic(Album, query, [publicSongs]);
   return { pagination, albums: items };
};

const listPlaylists = async (query) => {
   const search = readSearch(query);
   const people = getPeople();
   const songs = await Music.find(PUBLIC)
      .sort({ playCount: -1, _id: 1 })
      .limit(12)
      .select('title artist')
      .populate('artist', 'username avatar')
      .lean();

   const playlists = PLAYLISTS.map(({ days, title, username }, index) => {
      const { _id, role } = people.find((person) => person.username === username);

      return {
         _id: inventId(201 + index),
         title,
         user: { _id, username, avatar: '', role },
         // Dealt like cards: the first song to the first playlist, and so on.
         songs: songs.filter((song, place) => place % PLAYLISTS.length === index),
         coverUrl: '',
         coverFileId: '',
         isPublic: true,
         createdAt: daysAgo(days),
         updatedAt: daysAgo(days)
      };
   }).filter(({ title, user }) => `${title} ${user.username}`.toLowerCase().includes(search));

   const { pagination, items } = cutPage(playlists, query);
   return { pagination, playlists: items };
};

module.exports = {
   listUsers,
   listPendingArtists,
   listActions,
   listPayments,
   listSongs,
   listAlbums,
   listPlaylists
};
