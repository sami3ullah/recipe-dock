/**
 * The fixed list of units an Ingredient may use, or none. Kept to this list
 * so amounts stay consistent and convertible later. Count nouns ("3 eggs")
 * have no unit; the noun goes in the name.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
export const units = [
  "g",
  "kg",
  "ml",
  "l",
  "tsp",
  "tbsp",
  "cup",
  "oz",
  "lb",
  "fl oz",
  "pinch",
  "clove",
  "slice",
  "piece",
  "can",
  "bunch",
  "sprig",
  "handful",
] as const

export type Unit = (typeof units)[number]

const plurals: Readonly<Partial<Record<Unit, string>>> = {
  cup: "cups",
  pinch: "pinches",
  clove: "cloves",
  slice: "slices",
  piece: "pieces",
  can: "cans",
  bunch: "bunches",
  sprig: "sprigs",
  handful: "handfuls",
}

/** A unit as written after an amount: "1 cup", "2 cups", "250 g". */
export const unitLabel = (unit: Unit, amount: number | null): string =>
  amount !== null && amount > 1 ? (plurals[unit] ?? unit) : unit
