/**
 * Reads a typed Ingredient line, such as "250 g chicken" or
 * "2-3 cloves garlic, crushed", into a quantity, a unit from the fixed list,
 * a name and a note. The editor's composer runs it as the Member types, to
 * fill the amount and unit controls.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
import type { Unit } from "./recipe-units.ts"

export interface IngredientLine {
  readonly quantity: { readonly amount: number; readonly upTo: number | null } | null
  readonly unit: Unit | null
  readonly name: string
  readonly note: string
}

const vulgarFractions: Readonly<Record<string, number>> = {
  "½": 1 / 2,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅕": 1 / 5,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
}
const vulgar = Object.keys(vulgarFractions).join("")

const unitWords: ReadonlyArray<readonly [Unit, ReadonlyArray<string>]> = [
  ["g", ["g", "gm", "gms", "gr", "gram", "grams", "gramme", "grammes"]],
  ["kg", ["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms"]],
  ["ml", ["ml", "mls", "millilitre", "millilitres", "milliliter", "milliliters"]],
  ["l", ["l", "ltr", "ltrs", "litre", "litres", "liter", "liters"]],
  ["tsp", ["tsp", "tsps", "teaspoon", "teaspoons"]],
  ["tbsp", ["tbsp", "tbsps", "tbs", "tbl", "tablespoon", "tablespoons"]],
  ["cup", ["cup", "cups"]],
  ["oz", ["oz", "ounce", "ounces"]],
  ["lb", ["lb", "lbs", "pound", "pounds"]],
  ["pinch", ["pinch", "pinches"]],
  ["clove", ["clove", "cloves"]],
  ["slice", ["slice", "slices"]],
  ["piece", ["piece", "pieces", "pc", "pcs"]],
  ["can", ["can", "cans", "tin", "tins"]],
  ["bunch", ["bunch", "bunches"]],
  ["sprig", ["sprig", "sprigs"]],
  ["handful", ["handful", "handfuls"]],
]
const unitByWord: ReadonlyMap<string, Unit> = new Map(
  unitWords.flatMap(([unit, words]) => words.map((word) => [word, unit] as const)),
)

const round = (n: number) => Math.round(n * 1000) / 1000

/** Reads one amount at the start of `text`: "1 1/2", "1/2", "1½", "½", "1.5", "250". */
const readAmount = (text: string): { readonly value: number; readonly rest: string } | null => {
  const mixed = /^(\d+)\s+(\d+)\/(\d+)/.exec(text)
  if (mixed !== null) {
    const [all, whole, top, bottom] = mixed
    if (Number(bottom) === 0) return null
    return {
      value: round(Number(whole) + Number(top) / Number(bottom)),
      rest: text.slice(all.length),
    }
  }
  const fraction = /^(\d+)\/(\d+)/.exec(text)
  if (fraction !== null) {
    const [all, top, bottom] = fraction
    if (Number(bottom) === 0) return null
    return { value: round(Number(top) / Number(bottom)), rest: text.slice(all.length) }
  }
  const withVulgar = new RegExp(`^(\\d+(?:[.,]\\d+)?)?\\s*([${vulgar}])`).exec(text)
  if (withVulgar !== null) {
    const [all, whole, part] = withVulgar
    const value = Number((whole ?? "0").replace(",", ".")) + (vulgarFractions[part ?? ""] ?? 0)
    return { value: round(value), rest: text.slice(all.length) }
  }
  const decimal = /^(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(text)
  if (decimal !== null) {
    const [all] = decimal
    return { value: round(Number(all.replace(",", "."))), rest: text.slice(all.length) }
  }
  return null
}

/** Reads "2", "2-3" or "2 to 3" at the start of `text`. */
const readQuantity = (text: string) => {
  const first = readAmount(text)
  if (first === null || first.value <= 0) return null
  const range = /^\s*(?:-|–|to\s)\s*/.exec(first.rest)
  if (range !== null) {
    const second = readAmount(first.rest.slice(range[0].length))
    if (second !== null && second.value > first.value) {
      return { quantity: { amount: first.value, upTo: second.value }, rest: second.rest }
    }
  }
  return { quantity: { amount: first.value, upTo: null }, rest: first.rest }
}

/** The unit a word names ("tablespoons", "g"), if it names one. */
export const unitOfWord = (word: string): Unit | null =>
  unitByWord.get(word.toLowerCase().replace(/\.$/, "")) ?? null

/** Reads a unit word at the start of `text`, if it is a whole word. */
const readUnit = (text: string): { readonly unit: Unit; readonly rest: string } | null => {
  const fluid = /^(?:fl\.?\s*oz\.?|fluid\s+ounces?)(?=\s|$)/i.exec(text)
  if (fluid !== null) return { unit: "fl oz", rest: text.slice(fluid[0].length) }
  const word = /^([a-z]+)\.?(?=\s|$)/i.exec(text)
  if (word === null) return null
  const unit = unitByWord.get((word[1] ?? "").toLowerCase())
  return unit === undefined ? null : { unit, rest: text.slice(word[0].length) }
}

/**
 * Null for a line that holds no Ingredient: an empty line, or a heading such
 * as "For the sauce:", which the editor skips.
 */
export const readIngredientLine = (line: string): IngredientLine | null => {
  const text = line.trim()
  if (text.length === 0 || text.endsWith(":")) return null
  const comma = text.indexOf(",")
  const main = (comma === -1 ? text : text.slice(0, comma)).trim()
  const note = comma === -1 ? "" : text.slice(comma + 1).trim()

  const read = readQuantity(main)
  if (read === null) return { quantity: null, unit: null, name: main, note }
  const afterAmount = read.rest.trimStart()
  const unit = readUnit(afterAmount)
  return {
    quantity: read.quantity,
    unit: unit?.unit ?? null,
    name: (unit?.rest ?? afterAmount).trim(),
    note,
  }
}
