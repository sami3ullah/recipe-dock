/**
 * Search query tokenization and FTS5 prefix expressions.
 *
 * Effect-free so both server and browser can use the same word-boundary rules.
 */

const WORD = /[\p{L}\p{N}]+/gu

/** Normalizes text into lowercased word tokens matching SQLite FTS5's unicode61 tokenizer. */
export const searchTerms = (query: string): ReadonlyArray<string> => {
  const matches = query.toLowerCase().match(WORD)
  return matches === null ? [] : matches
}

/**
 * Builds an FTS5 MATCH expression requiring every typed word to match the
 * start of a word in any indexed column (`"w1"* "w2"*`). Returns null when
 * the query has no searchable words.
 */
export const ftsMatchExpression = (query: string): string | null => {
  const terms = searchTerms(query)
  return terms.length === 0 ? null : terms.map((term) => `"${term}"*`).join(" ")
}

/**
 * Builds a title-only FTS5 MATCH expression requiring every typed word to
 * match the start of a word in `title`.
 */
export const ftsTitleMatchExpression = (query: string): string | null => {
  const terms = searchTerms(query)
  return terms.length === 0 ? null : terms.map((term) => `title : "${term}"*`).join(" ")
}

/**
 * True when `terms` is non-empty and every term matches the start of at least
 * one word in `text` (case-insensitive).
 */
export const wordPrefixMatches = (text: string, terms: ReadonlyArray<string>): boolean => {
  if (terms.length === 0) return false
  const words = searchTerms(text)
  return terms.every((term) => words.some((word) => word.startsWith(term)))
}
