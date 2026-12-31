import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

// The rules of the design as tests: what only stands in a document is forgotten at the next change.
const HERE = new URL('.', import.meta.url)
const SRC = new URL('..', HERE)
const read = (name, folder = HERE) => readFileSync(new URL(name, folder), 'utf8').replaceAll('\r\n', '\n')

// Every line of a style sheet together with the blocks it stands in.
const linesOf = (name) => {
  const lines = []
  const blocks = []
  for (const [, text, end] of read(name).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]*)([{};])/g)) {
    const part = text.trim().replace(/\s+/g, ' ')
    if (end === '{') blocks.push(part)
    const colon = part.indexOf(':')
    if (end !== '{' && colon > 0) lines.push({ name, block: blocks.join(' > '), property: part.slice(0, colon), value: part.slice(colon + 1).trim() })
    if (end === '}') blocks.pop()
  }
  return lines
}

const sheets = readdirSync(HERE).filter((name) => name.endsWith('.css'))
const newLines = sheets.flatMap(linesOf)
const allLines = [...newLines, ...linesOf('../index.css')]
const inPages = newLines.filter(({ name }) => !['tokens.css', 'fonts.css'].includes(name))

const mustBeEmpty = (lines, rule) => assert.deepEqual(lines.map(({ name, block, property, value }) => `${name}: ${block} { ${property}: ${value} }`), [], rule)

test('a text has one of the sizes of the scale', () => {
  const sizes = newLines.filter(({ property }) => property.startsWith('--type-')).map(({ value }) => Number(value.match(/calc\((\d+)rem \/ 14\)/)?.[1]))
  assert.deepEqual([...new Set(sizes)].sort((a, b) => a - b), [12, 14, 16, 20, 24, 32, 40])

  mustBeEmpty(inPages.filter(({ property, value }) => (property === 'font-size' || property === 'font') && !/^(inherit|var\(--type-[a-z]+\))$/.test(value)), 'use one of the tokens --type-…')
})

test('hover styles are only for a mouse: on a phone they stay after the tap', () => {
  mustBeEmpty(allLines.filter(({ block }) => block.includes(':hover') && !block.includes('(hover: hover)')), 'put it into @media (hover: hover) and (pointer: fine)')
})

test('only what the graphics card can move is moved', () => {
  mustBeEmpty(allLines.filter(({ property, value }) => property.startsWith('transition') && /\b(all|width|height|margin|padding|top|left|right|bottom|ease-in)\b(?!-)/.test(value)), 'use transform, opacity or clip-path, and never ease-in')
})

test('the wheel of a mouse moves the page everywhere', () => {
  // "contain" holds the wheel, also in a box that has nothing to scroll: the page stands still under the mouse. Sideways ("-x") is fine.
  mustBeEmpty(allLines.filter(({ name, block, property, value }) => /^overscroll-behavior(-y|-block)?$/.test(property) && value !== 'auto' && name !== 'sheet.css' && block !== 'html'), 'only an open sheet may hold the page')
})

test('every colour of the pages comes from the tokens', () => {
  // Black under a video and in shadows is black in both themes.
  mustBeEmpty(inPages.filter(({ value }) => /#(?!000\b)[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\((?!0 0 0 )/i.test(value)), 'add a token, then it works in the light theme too')
})

test('every variable that is used exists', () => {
  const scripts = readdirSync(SRC, { recursive: true }).filter((name) => /\.jsx?$/.test(name) && !name.includes('.test.')).map((name) => read(name.replaceAll('\\', '/'), SRC)).join('\n')
  const known = new Set([...allLines.map(({ property }) => property), ...scripts.match(/--[a-z][\w-]*/g)])
  const isKnown = (name) => known.has(name) || known.has(name.replace(/\d+$/, '')) // `--h${number}` in a script

  // var(--name, something) has an answer when the variable is missing. A missing one without it makes the whole line invalid, silently.
  mustBeEmpty(allLines.filter(({ value }) => [...value.matchAll(/var\((--[\w-]+)\)/g)].some(([, name]) => !isKnown(name))), 'this variable is defined nowhere')
})
