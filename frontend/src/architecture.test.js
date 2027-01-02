// The rules of ARCHITECTURE.md that a machine can check: who may import whom.
// Something fails here? Then the new code stands in the wrong place, or the structure has really changed.
// In the second case change the page and this file together, and say why in the pull request.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const SRC = dirname(fileURLToPath(import.meta.url))

// From the ground up. A folder may use the folders before it, never one after it.
const ORDER = [
  'config', 'domain', 'api', 'utils', 'store', 'hooks', 'features',
  'components', 'components/ui', 'components/common', 'components/song', 'components/player', 'components/layout',
  'pages', 'the frame',
]
// Only these two send requests. Everybody else may ask the API for the words of an error, and whether the server still sleeps.
const SEND_REQUESTS = ['store', 'features']
const FOR_EVERYBODY = ['getApiErrorMessage', 'isServerWaking', 'subscribeToWake', 'waitForServer']
// This list only gets shorter: who takes such a file away, or uses it again, takes it out here.
const NOBODY_USES = [
  'components/PulsewaveLogo.jsx', 'features/user/useUserData.js', 'pages/NotFound.jsx',
  'utils/playlistPalette.js', 'utils/subscriptionEligibility.js',
]

const walk = (folder) => readdirSync(folder, { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? walk(join(folder, entry.name)) : [join(folder, entry.name)]))
const nameOf = (file) => relative(SRC, file).replaceAll('\\', '/')
const isFile = (file) => statSync(file, { throwIfNoEntry: false })?.isFile()

const files = walk(SRC).filter((file) => /\.jsx?$/.test(file) && !/\.test\.jsx?$/.test(file) && !nameOf(file).startsWith('test/'))

/** "@/store" and "./Icon" as a file. Nothing for a package. */
const find = (from, name) => {
  const path = name.startsWith('@/') ? join(SRC, name.slice(2)) : name.startsWith('.') ? resolve(dirname(from), name) : null
  return path && [path, `${path}.js`, `${path}.jsx`, join(path, 'index.js'), join(path, 'index.jsx')].find(isFile)
}

/** import { a, b } from 'x', export * from 'x', import 'x', import('x') */
const importsOf = (file) => {
  const text = readFileSync(file, 'utf8')
  const named = [...text.matchAll(/(?:^|\n)\s*(?:import|export)\s([^;'"]*?)\sfrom\s+['"]([^'"]+)['"]/g)]
    .map(([, what, name]) => ({ name, what: what.replace(/[{}]/g, '').split(',').map((word) => word.trim()).filter(Boolean) }))
  const whole = [...text.matchAll(/import\s*\(?\s*['"]([^'"]+)['"]/g)].map(([, name]) => ({ name, what: [] }))
  return [...named, ...whole].map((entry) => ({ ...entry, file: find(file, entry.name) }))
}

const folderOf = (file) => {
  const [first, second, third] = nameOf(file).split('/')
  if (!second) return 'the frame'
  return first === 'components' && third ? `${first}/${second}` : first
}

const uses = new Map(files.map((file) => [file, importsOf(file)]))
/** All imports of a file of ours that break a rule, as "who -> whom" */
const against = (rule) => files.flatMap((file) => uses.get(file)
  .filter((entry) => entry.file && rule(folderOf(file), folderOf(entry.file), entry))
  .map((entry) => `${nameOf(file)} -> ${nameOf(entry.file)}`))

test('each folder has its place in the order', () => {
  assert.deepEqual([...new Set(files.map(folderOf))].filter((folder) => !ORDER.includes(folder)), [])
})

test('a folder only uses the folders before it', () => {
  assert.deepEqual(against((folder, other) => ORDER.indexOf(other) > ORDER.indexOf(folder)), [])
})

test('only stores and the hooks in features send requests', () => {
  assert.deepEqual(against((folder, other, { what }) => other === 'api' && folder !== 'api' && !SEND_REQUESTS.includes(folder)
    && (!what.length || !what.every((word) => FOR_EVERYBODY.includes(word)))), [])
})

test('only api/client.js knows Axios', () => {
  assert.deepEqual(files.filter((file) => uses.get(file).some(({ name }) => name === 'axios')).map(nameOf), ['api/client.js'])
})

test('files do not import each other in a circle', () => {
  const done = new Set()
  const circles = []
  const go = (file, way) => {
    if (way.includes(file)) { circles.push([...way.slice(way.indexOf(file)), file].map(nameOf).join(' -> ')); return }
    if (done.has(file)) return
    for (const { file: next } of uses.get(file) || []) if (next) go(next, [...way, file])
    done.add(file)
  }
  files.forEach((file) => go(file, []))
  assert.deepEqual(circles, [])
})

test('every import leads to a file, and nobody forgot one', () => {
  const lost = files.flatMap((file) => uses.get(file).filter(({ name, file: target }) => /^(@\/|\.)/.test(name) && !target)
    .map(({ name }) => `${nameOf(file)}: ${name}`))
  assert.deepEqual(lost, [])
  const used = new Set([...uses.values()].flat().map(({ file }) => file))
  assert.deepEqual(files.filter((file) => !used.has(file)).map(nameOf).sort(), ['main.jsx', ...NOBODY_USES].sort())
})
