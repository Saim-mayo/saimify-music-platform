// "Brahmāstra" is also found with a plain a.
const toPlain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Is every word of the search in this text? The order does not matter. Without a word everything is found. */
export const hasWords = (text, search) => {
  const plain = toPlain(text)
  return toPlain(search).split(/\s+/).every((word) => plain.includes(word))
}
