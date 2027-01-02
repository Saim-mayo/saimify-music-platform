/**
 * Is the live site all right? This asks it like a visitor: for the page, its script and a song.
 * With a commit it first waits until this commit runs. It changes nothing.
 *
 *   node src/scripts/checkLive.js https://saimify-music-platform.vercel.app [commit]
 *
 * GitHub runs it after every merge and every hour, see .github/workflows/live.yml.
 */
/* global fetch */
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

const ask = async (url) => {
   const res = await fetch(url, { signal: AbortSignal.timeout(30 * 1000) });
   if (!res.ok) throw new Error(`${url} answers ${res.status}`);
   return res;
};

const findCommit = async (site, commit) => {
   const { commit: running } = await (await ask(`${site}/api/health`)).json();
   if (!running) throw new Error('The site does not name its commit. Vercel has to expose its system variables');
   if (running !== commit) throw new Error(`The site runs ${running} and not ${commit}`);
};

const findPage = async (site) => {
   const page = await (await ask(`${site}/`)).text();
   const [script] = page.match(/\/assets\/[^"]+\.js/) || [];
   if (!script) throw new Error('The page has no script');
   // For an unknown address the hosting sends the page, with the status 200.
   const type = (await ask(site + script)).headers.get('content-type');
   if (!/javascript/.test(type)) throw new Error(`${script} is ${type}`);
};

const findSong = async (site) => {
   const { songs } = await (await ask(`${site}/api/music/all-songs?limit=1`)).json();
   if (!songs?.songs?.length) throw new Error('The list of songs is empty');
};

/** Asks again until the answer is right. After waitMs the last problem counts. */
const waitFor = async (question, waitMs, pauseMs) => {
   const end = Date.now() + waitMs;
   for (;;) {
      try {
         return await question();
      } catch (problem) {
         if (Date.now() + pauseMs > end) throw problem;
         await sleep(pauseMs);
      }
   }
};

const checkLive = async ({ site, commit, buildMs = 10 * 60 * 1000, wakeMs = 90 * 1000, pauseMs = 15 * 1000 }) => {
   if (commit) await waitFor(() => findCommit(site, commit), buildMs, pauseMs);
   // One lost request is no broken site.
   await waitFor(() => findPage(site), wakeMs, pauseMs);
   await waitFor(() => findSong(site), wakeMs, pauseMs);
};

if (require.main === module) {
   const [site, commit] = process.argv.slice(2);
   checkLive({ site, commit })
      .then(() => console.log(`The site is all right${commit ? ` and runs ${commit}` : ''}.`))
      .catch((problem) => {
         console.error(`The site is NOT all right: ${problem.message}`);
         process.exitCode = 1;
      });
}

module.exports = { checkLive };
