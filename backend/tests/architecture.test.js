// The rules of docs/ARCHITECTURE.md that a machine can check: who may use whom.
// Something fails here? Then the new code stands in the wrong place, or the structure has really changed.
// In the second case change the page and this file together, and say why in the pull request.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '../src');

// From the ground up. A folder may use the folders before it, never one after it.
const ORDER = [
   'constants', 'config', 'models', 'utils', 'services',
   'validators', 'middlewares', 'controllers', 'routes', 'the start', 'scripts'
];

// Older code that breaks a rule. These lists only get shorter: who repairs a line takes it out here.
const USES_A_HIGHER_FOLDER = [
   'config/db.js -> services/planCache.service.js',
   'config/passport.js -> models/user.model.js',
   'config/passport.js -> utils/tokenStore.js',
   'config/plans.js -> services/planCache.service.js'
];
const READS_THE_DATABASE_ITSELF = [
   'controllers/admin.controller.js -> models/adminActionLog.model.js',
   'controllers/admin.controller.js -> models/album.model.js',
   'controllers/admin.controller.js -> models/music.model.js',
   'controllers/admin.controller.js -> models/payment.model.js',
   'controllers/admin.controller.js -> models/playlist.model.js',
   'controllers/admin.controller.js -> models/refreshToken.model.js',
   'controllers/admin.controller.js -> models/user.model.js',
   'controllers/auth.controller.js -> models/user.model.js',
   'controllers/music.controller.js -> models/music.model.js',
   'controllers/payment.controller.js -> models/payment.model.js',
   'controllers/payment.controller.js -> models/user.model.js',
   'controllers/user.controller.js -> models/user.model.js'
];
const NOBODY_USES = ['services/songAccess.service.js'];

const walk = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (
   entry.isDirectory() ? walk(path.join(folder, entry.name)) : [path.join(folder, entry.name)]
));
const nameOf = (file) => path.relative(SRC, file).replaceAll('\\', '/');
const folderOf = (file) => (nameOf(file).includes('/') ? nameOf(file).split('/')[0] : 'the start');

const files = walk(SRC).filter((file) => file.endsWith('.js'));
// Without the comments: they may talk about everything.
const code = new Map(files.map((file) => [
   file,
   fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '')
]));

/** [what stands in require(), the file behind it]. A package has no file. */
const uses = new Map(files.map((file) => [
   file,
   [...code.get(file).matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)].map(([, name]) => {
      const target = name.startsWith('.') && path.resolve(path.dirname(file), name);
      return [name, target && [target, `${target}.js`].find((one) => fs.statSync(one, { throwIfNoEntry: false })?.isFile())];
   })
]));
/** All connections inside src that break a rule, as "who -> whom" */
const against = (rule) => files.flatMap((file) => uses.get(file)
   .filter(([, target]) => files.includes(target) && rule(folderOf(file), folderOf(target)))
   .map(([, target]) => `${nameOf(file)} -> ${nameOf(target)}`)).sort();

test('each folder has its place in the order', () => {
   expect([...new Set(files.map(folderOf))].filter((folder) => !ORDER.includes(folder))).toEqual([]);
});

test('a folder only uses the folders before it', () => {
   expect(against((folder, other) => ORDER.indexOf(other) > ORDER.indexOf(folder))).toEqual(USES_A_HIGHER_FOLDER);
});

test('a controller leaves the database to a service', () => {
   expect(against((folder, other) => folder === 'controllers' && other === 'models')).toEqual(READS_THE_DATABASE_ITSELF);
});

test('a service does not know the request, so a script or a test can use it', () => {
   const knows = files.filter((file) => folderOf(file) === 'services'
      && (/\b(req|res)\s*[.,)]/.test(code.get(file)) || uses.get(file).some(([name]) => name.startsWith('express'))));
   expect(knows.map(nameOf)).toEqual([]);
});

test('one file knows each service from outside, and the settings stand in config', () => {
   const whoUses = (name) => files.filter((file) => uses.get(file).some(([used]) => used === name)).map(nameOf);
   expect(whoUses('stripe')).toEqual(['config/stripe.js']);
   expect(whoUses('@imagekit/nodejs')).toEqual(['services/storage.service.js']);
   const readsSettings = files.filter((file) => code.get(file).includes('process.env') && !['config', 'scripts'].includes(folderOf(file)));
   expect(readsSettings.map(nameOf)).toEqual(['serverless.js']);
});

test('files do not use each other in a circle', () => {
   const done = new Set();
   const circles = [];
   const go = (file, way) => {
      if (way.includes(file)) {
         circles.push([...way.slice(way.indexOf(file)), file].map(nameOf).join(' -> '));
         return;
      }
      if (done.has(file)) return;
      uses.get(file)?.forEach(([, target]) => target && go(target, [...way, file]));
      done.add(file);
   };
   files.forEach((file) => go(file, []));
   expect(circles).toEqual([]);
});

test('every require leads to a file, and nobody forgot one', () => {
   const lost = files.flatMap((file) => uses.get(file)
      .filter(([name, target]) => name.startsWith('.') && !target).map(([name]) => `${nameOf(file)}: ${name}`));
   expect(lost).toEqual([]);
   const used = new Set([...uses.values()].flat().map(([, target]) => target));
   const alone = files.filter((file) => !used.has(file) && folderOf(file) !== 'scripts').map(nameOf);
   expect(alone).toEqual(['serverless.js', ...NOBODY_USES]);
});
