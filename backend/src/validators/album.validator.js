const { body } = require('express-validator');
const Album = require('../models/album.model');
const { titleRule } = require('./title.validator');

const LONGEST_TITLE = 100;

const createAlbumValidation = [
   titleRule(body('title'), LONGEST_TITLE),

   body('musics')
      .custom((value) => {
         if (Array.isArray(value) && value.length > 0) {
            return true;
         }

         if (typeof value === 'string') {
            const trimmed = value.trim();
            if (!trimmed) {
               return false;
            }

            try {
               const parsed = JSON.parse(trimmed);
               return Array.isArray(parsed) && parsed.length > 0;
            } catch {
               return trimmed.split(',').map((item) => item.trim()).filter(Boolean).length > 0;
            }
         }

         return false;
      })
      .withMessage('At least one music is required')
];

const updateAlbumValidation = [
   titleRule(body('title').optional(), LONGEST_TITLE, (title, req) => (
      Album.exists({ _id: req.params.albumId, title })
   )),
   body('visibility')
      .optional()
      .isIn(['public', 'private'])
      .withMessage('Invalid album visibility option'),
   body('genre')
      .optional()
      .isString()
      .withMessage('Genre must be a string')
];

module.exports = {
   createAlbumValidation
};
// Export update validation too
module.exports.updateAlbumValidation = updateAlbumValidation;