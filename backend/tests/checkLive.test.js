const http = require('http');
const { checkLive } = require('../src/scripts/checkLive');

describe('the check of the live site', () => {
   let server;
   let site;
   let answers; // address -> [status, type, body]
   let asked;

   const json = (body) => [200, 'application/json', JSON.stringify(body)];
   const PAGE = [200, 'text/html', '<div id="root"></div><script src="/assets/index-1.js"></script>'];

   beforeAll((done) => {
      server = http.createServer((req, res) => {
         asked.push(req.url);
         // Like vercel.json: every unknown address is the page.
         const answer = answers[req.url] || PAGE;
         const [status, type, body] = typeof answer === 'function' ? answer() : answer;
         res.writeHead(status, { 'content-type': type }).end(body);
      }).listen(0, '127.0.0.1', () => {
         site = `http://127.0.0.1:${server.address().port}`;
         done();
      });
   });
   afterAll((done) => { server.close(done); });

   beforeEach(() => {
      asked = [];
      answers = {
         '/api/health': json({ commit: 'new' }),
         '/': PAGE,
         '/assets/index-1.js': [200, 'text/javascript; charset=utf-8', 'run()'],
         '/api/music/all-songs?limit=1': json({ songs: { songs: [{ title: 'Kesariya' }] } })
      };
   });

   const check = (commit, buildMs = 0) => checkLive({ site, commit, buildMs, wakeMs: 60, pauseMs: 20 });

   it('is green when the new commit runs, with its page and songs', async () => {
      await expect(check('new')).resolves.toBeUndefined();
   });

   it('waits until the new commit runs', async () => {
      let tries = 0;
      answers['/api/health'] = () => { tries += 1; return json({ commit: tries < 3 ? 'old' : 'new' }); };

      await expect(check('new', 5000)).resolves.toBeUndefined();
      expect(tries).toBe(3);
   });

   it('is red when the old commit stays, or when the site does not name one', async () => {
      answers['/api/health'] = json({ commit: 'old' });
      await expect(check('new')).rejects.toThrow('The site runs old and not new');

      answers['/api/health'] = json({ status: 'ok' });
      await expect(check('new')).rejects.toThrow('does not name its commit');
   });

   it('does not ask for the commit when nobody waits for one', async () => {
      answers['/api/health'] = json({ commit: 'old' });

      await expect(check('')).resolves.toBeUndefined();
      expect(asked).not.toContain('/api/health');
   });

   it.each([
      ['the page does not come', '/', [500, 'text/html', ''], 'answers 500'],
      ['the page has no script', '/', [200, 'text/html', '<p>404</p>'], 'no script'],
      ['the script is missing, and the page comes instead', '/assets/index-1.js', PAGE, 'is text/html'],
      ['the server does not start', '/api/music/all-songs?limit=1', [500, 'text/plain', 'FUNCTION_INVOCATION_FAILED'], 'answers 500'],
      ['there are no songs', '/api/music/all-songs?limit=1', json({ songs: { songs: [] } }), 'list of songs is empty']
   ])('is red when %s', async (_name, address, answer, problem) => {
      answers[address] = answer;
      await expect(check()).rejects.toThrow(problem);
   });

   it('forgives one lost request', async () => {
      let tries = 0;
      const songs = answers['/api/music/all-songs?limit=1'];
      answers['/api/music/all-songs?limit=1'] = () => { tries += 1; return tries === 1 ? [503, 'text/plain', ''] : songs; };

      await expect(check()).resolves.toBeUndefined();
   });
});
