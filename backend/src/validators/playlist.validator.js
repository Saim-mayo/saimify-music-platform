const { body } = require('express-validator');
const { param } = require('express-validator');
const Playlist = require('../models/playlist.model');
const { titleRule } = require('./title.validator');

const LONGEST_TITLE = 100;

const createPlaylistValidator = [
   titleRule(body('title'), LONGEST_TITLE),

   body('isPublic')
      .optional()
      .isBoolean().withMessage('isPublic must be boolean')
];

const songActionValidator = [
   body('playlistId')
      .notEmpty().withMessage('playlistId required')
      .isMongoId().withMessage('Invalid playlistId'),

   body('songId')
      .notEmpty().withMessage('songId required')
      .isMongoId().withMessage('Invalid songId')
];

const updatePlaylistValidator = [
   param('playlistId')
      .isMongoId()
      .withMessage('Invalid playlistId'),

   titleRule(body('title').optional(), LONGEST_TITLE, (title, req) => (
      Playlist.exists({ _id: req.params.playlistId, title })
   ))
];

const playlistIdParamValidator = [
   param('playlistId')
      .isMongoId()
      .withMessage('Invalid playlistId')
];
module.exports = {
   createPlaylistValidator,
   updatePlaylistValidator,
   songActionValidator,
   playlistIdParamValidator
};