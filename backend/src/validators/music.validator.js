const { body } = require('express-validator');
const { param } = require('express-validator');
const Music = require('../models/music.model');
const { titleRule } = require('./title.validator');

const LONGEST_TITLE = 120;

const createSongValidation = [
   titleRule(body('title'), LONGEST_TITLE)
];

const updateSongValidation = [
   titleRule(body('title').optional(), LONGEST_TITLE, (title, req) => (
      Music.exists({ _id: req.params.songId, title })
   )),
   body('visibility')
      .optional()
      .isIn(['public', 'private', 'unlisted'])
      .withMessage('Invalid visibility option'),
   body('premiumOnly')
      .optional()
      .isBoolean()
      .withMessage('premiumOnly must be boolean'),
   body('allowDownload')
      .optional()
      .isBoolean()
      .withMessage('allowDownload must be boolean'),
   body('genre')
      .optional()
      .isString()
      .withMessage('Genre must be a string')
];

const songIdValidator = [
   param('songId').isMongoId().withMessage('Invalid songId')
];

const albumIdValidator = [
   param('albumId').isMongoId().withMessage('Invalid albumId')
];
module.exports = {
   createSongValidation,
   songIdValidator,
   albumIdValidator
};
// Export update validation as well
module.exports.updateSongValidation = updateSongValidation;