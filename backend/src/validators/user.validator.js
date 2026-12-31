const { body } = require('express-validator');
const { usernameRule } = require('./auth.validator');

// =====================================
// UPDATE PROFILE
// =====================================

const updateProfileValidator = [

   usernameRule(
      body('username')
         .optional()
         .isString()
         .withMessage('Username must be a text')
         .bail()
         // The form sends the name with every new bio, and a name from Google
         // can hold other letters.
         .if((username, { req }) => username.trim() !== req.user.username)
   ),

   body('bio').optional()
      .isLength({ max: 500 })
      .withMessage('Bio too long')

];

// =====================================
// SET PASSWORD
// =====================================

const setPasswordValidator = [

   body('password')

      .notEmpty()

      .withMessage('Password required')

      .isLength({ min: 6 })

      .withMessage('Password must be at least 6 characters')

];

module.exports = {

   updateProfileValidator,

   setPasswordValidator

};