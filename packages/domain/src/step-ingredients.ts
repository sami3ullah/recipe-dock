/**
 * Helpers the editor's Step sheet runs as the Member writes a Step:
 * pre-filling the Ingredients it uses from its words (Ingredient-name
 * matching), nudging towards linked amounts, and "Split in two".
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
import { unitOfWord } from "./ingredient-line.ts"

interface Named {
  readonly id: string
  readonly name: string
}

/** Words that describe an Ingredient rather than name it ("fresh coriander", "red onions"). */
const describing: ReadonlySet<string> = new Set([
  "fresh",
  "dried",
  "ground",
  "large",
  "small",
  "medium",
  "red",
  "green",
  "yellow",
  "white",
  "black",
  "ripe",
  "boneless",
  "skinless",
  "chopped",
  "minced",
  "sliced",
  "whole",
  "plain",
  "salted",
  "unsalted",
  "extra",
  "virgin",
  "frozen",
  "raw",
  "cooked",
])

const wordsOf = (text: string): ReadonlyArray<string> =>
  text.toLowerCase().match(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu) ?? []

/** The same word, allowing for plurals: tomato/tomatoes, chilli/chillies, berry/berries, leaf/leaves. */
const sameWord = (a: string, b: string): boolean => {
  if (a === b) return true
  const [one, other] = a.length <= b.length ? [a, b] : [b, a]
  return (
    other === `${one}s` ||
    other === `${one}es` ||
    (one.endsWith("y") && other === `${one.slice(0, -1)}ies`) ||
    (one.endsWith("f") && other === `${one.slice(0, -1)}ves`)
  )
}

/** Where `phrase` appears in `words`, as word positions. */
const occurrences = (words: ReadonlyArray<string>, phrase: ReadonlyArray<string>) => {
  const found: Array<number> = []
  if (phrase.length === 0) return found
  for (let at = 0; at + phrase.length <= words.length; at++) {
    if (phrase.every((word, i) => sameWord(word, words[at + i] ?? ""))) found.push(at)
  }
  return found
}

/** What else a Step may call an Ingredient: "chicken" for "Chicken breast", "onions" for "Red onions". */
const shortName = (name: ReadonlyArray<string>): ReadonlyArray<string> => {
  const rest = name.slice(name.findIndex((word) => !describing.has(word)))
  if (rest.length === 0 || rest.length === name.length) {
    return name.length > 1 && (name[0]?.length ?? 0) >= 3 ? name.slice(0, 1) : []
  }
  return rest
}

/**
 * The Ingredients a Step's text mentions, in the Recipe's order: by full
 * name first (longest names first, so "garlic paste" isn't also "garlic"),
 * then by a shorter name ("the chicken" for "Chicken breast"). Plurals
 * match ("tomatoes" for "tomato"). A word is only ever one Ingredient.
 */
export const matchStepIngredients = (
  text: string,
  ingredients: ReadonlyArray<Named>,
): ReadonlyArray<string> => {
  const words = wordsOf(text)
  const taken = new Set<number>()
  const matched = new Set<string>()
  const named = ingredients
    .map((ingredient) => ({ ingredient, name: wordsOf(ingredient.name) }))
    .filter(({ name }) => name.length > 0)

  const claim = (id: string, phrase: ReadonlyArray<string>) => {
    for (const at of occurrences(words, phrase)) {
      const span = phrase.map((_, i) => at + i)
      if (span.some((i) => taken.has(i))) continue
      for (const i of span) taken.add(i)
      matched.add(id)
    }
  }

  const longestFirst = named.toSorted((a, b) => b.name.length - a.name.length)
  for (const { ingredient, name } of longestFirst) claim(ingredient.id, name)
  for (const { ingredient, name } of longestFirst) {
    if (!matched.has(ingredient.id)) claim(ingredient.id, shortName(name))
  }
  return ingredients.filter(({ id }) => matched.has(id)).map(({ id }) => id)
}

const amountThenWord = /(?:\d+(?:[.,/]\d+)?\s*[½⅓⅔¼¾⅕⅛⅜⅝⅞]?|[½⅓⅔¼¾⅕⅛⅜⅝⅞])\s*([a-z]+\.?)/giu

/**
 * Whether a Step's text writes an Ingredient amount ("2 tbsp oil",
 * "250g chicken"), which won't scale. Times and temperatures don't count.
 */
export const mentionsAmount = (text: string): boolean =>
  [...text.matchAll(amountThenWord)].some(([, word]) => unitOfWord(word ?? "") !== null)

/**
 * Splits a Step in two at the break nearest its middle: a sentence end, else
 * a comma or semicolon, else a space. Null when there is nowhere to split.
 */
export const splitStepText = (text: string): readonly [string, string] | null => {
  const trimmed = text.trim()
  const middle = trimmed.length / 2
  for (const breaks of [/[.!?]\s+/g, /[,;]\s+/g, /\s+/g]) {
    const cuts = [...trimmed.matchAll(breaks)].map((m) => ({
      end: m.index + m[0].trimEnd().length,
      next: m.index + m[0].length,
    }))
    const nearest = cuts.reduce<(typeof cuts)[number] | null>(
      (best, cut) =>
        best === null || Math.abs(cut.end - middle) < Math.abs(best.end - middle) ? cut : best,
      null,
    )
    if (nearest !== null) {
      return [trimmed.slice(0, nearest.end), trimmed.slice(nearest.next)]
    }
  }
  return null
}
