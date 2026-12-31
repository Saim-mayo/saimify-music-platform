const PREFIX = 'demo_';
const LONGEST = 20; // as for everybody, see auth.validator.js

/**
 * The name of a demo account begins with "demo_", also when the visitor chooses
 * it. Any other name would be taken for real people until the account is gone.
 */
const toDemoName = (name) => (
   name.startsWith(PREFIX) ? name : `${PREFIX}${name}`
).slice(0, LONGEST);

module.exports = { toDemoName };
