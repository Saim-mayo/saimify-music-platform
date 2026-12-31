// The header can be 16 KB long, and every download saves it. Real browsers need
// less than this.
const LONGEST = 300;

const getUserAgent = (req) => (req.get('user-agent') || '').slice(0, LONGEST);

module.exports = { getUserAgent };
