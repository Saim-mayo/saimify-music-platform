// Entry point for serverless hosting (Vercel), server.js is the one for a normal
// server. Nothing runs all the time here: the first request of a new instance
// opens the database connection and the following ones use it again.
process.env.NODE_ENV ||= 'production';

const app = require('./app');
const connectDB = require('./config/db');

let connection = null;

module.exports = async (req, res) => {
   try {
      connection ??= connectDB();
      await connection;
   } catch {
      // connectDB has logged the reason. The next request tries again.
      connection = null;
      res.writeHead(503, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
         success: false,
         message: 'The database cannot be reached. Please try again in a minute.'
      }));
   }

   return app(req, res);
};
