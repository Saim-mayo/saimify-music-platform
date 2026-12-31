const express = require('express');
const { blockDemo } = require('../middlewares/demo.middleware');
const demoAdmin = require('../services/demoAdmin.service');

const router = express.Router();

/**
 * The admin area for a demo account: every page shows something, but no real
 * person, and no button changes anything.
 *
 * admin.routes.js puts this router before all of its own routes. Real users
 * leave it at once. A demo account always gets its answer in here, so it can
 * never reach a real admin route, also not one that somebody adds later.
 */
router.use((req, res, next) => (req.user.isDemo ? next() : next('router')));

const sendList = (getList) => async (req, res) => (
   res.json({ success: true, isDemo: true, ...await getList(req.query) })
);

router.get('/users', sendList(demoAdmin.listUsers));
router.get('/artists/pending', sendList(demoAdmin.listPendingArtists));
router.get('/audit-log', sendList(demoAdmin.listActions));
router.get('/payments', sendList(demoAdmin.listPayments));
router.get('/songs', sendList(demoAdmin.listSongs));
router.get('/albums', sendList(demoAdmin.listAlbums));
router.get('/playlists', sendList(demoAdmin.listPlaylists));

const changeNothing = (req, res) => (
   res.json({ success: true, isDemo: true, message: 'Demo: nothing was changed.' })
);

router.patch('/users/:userId/ban', changeNothing);
router.patch('/users/:userId/unban', changeNothing);
router.patch('/users/:userId/subscription/cancel', changeNothing);
router.patch('/artists/:userId/approve', changeNothing);
router.patch('/artists/:userId/reject', changeNothing);
router.delete('/playlists/:playlistId', changeNothing);
router.post('/announcements', changeNothing);

// Everything else.
router.use(blockDemo);

module.exports = router;
