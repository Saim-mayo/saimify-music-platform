/** The first letters of the first two words, for a place without a picture. An emoji is one letter here, word[0] would cut it in half. */
export const getInitials = (text) => text.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((word) => [...word][0].toUpperCase()).join('')
