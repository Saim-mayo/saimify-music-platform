/**
 * The rule for the title of a song, an album or a playlist.
 *
 * isOldTitle: a title from before this rule can be longer. The forms send it
 * together with every other change, so it has to pass while it stays the same.
 */
const titleRule = (chain, longest, isOldTitle = () => false) => chain
   .isString()
   .withMessage('Title is required')
   .bail()
   .trim()
   .custom(async (title, { req }) => {
      const hasRightLength = title.length >= 2 && title.length <= longest;
      if (!hasRightLength && !await isOldTitle(title, req)) throw new Error('Wrong length');
   })
   .withMessage(`Title must be between 2 and ${longest} characters`);

module.exports = { titleRule };
