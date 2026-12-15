/**
 * Pure domain formatting, scaling and rounding for Ingredient quantities (#25).
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */
import type { Unit } from "./recipe-units.ts"

export interface QuantityValue {
  readonly amount: number
  readonly upTo: number | null
}

/**
 * Formatted quantity parts so UI can render the bracketed decimal smaller and
 * muted: `{ main: "1¾", decimal: "(1.75)" }` or `{ main: "250", decimal: null }`.
 */
export interface FormattedQuantity {
  readonly main: string
  readonly decimal: string | null
}

/** Units displayed as plain numbers (metric + oz/lb). Everything else is fraction-first. */
const plainNumberUnits: ReadonlySet<Unit> = new Set(["g", "ml", "kg", "l", "oz", "lb"])

/** Units that never scale ("pinch", "handful"). */
const unscalableUnits: ReadonlySet<Unit> = new Set(["pinch", "handful"])

/** Fractions used for rounding scaled spoons, cups and counts (#25). */
const snapFractions: ReadonlyArray<number> = [0, 1 / 8, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1]

/** Displayable vulgar fractions for formatting (includes eighths if owner entered them). */
const displayFractions: ReadonlyArray<readonly [number, string]> = [
  [1 / 8, "⅛"],
  [1 / 4, "¼"],
  [1 / 3, "⅓"],
  [3 / 8, "⅜"],
  [1 / 2, "½"],
  [5 / 8, "⅝"],
  [2 / 3, "⅔"],
  [3 / 4, "¾"],
  [7 / 8, "⅞"],
]

const FRACTION_EPSILON = 0.015

/** Decimal string with at most 2 places and no trailing zeros ("1.75", "0.5", "0.33", "2"). */
const formatDecimal = (n: number): string => {
  const rounded = Math.round(n * 100) / 100
  return String(rounded)
}

/** Formats one value for a fraction-first unit. */
const formatSingleFraction = (
  n: number,
): { readonly main: string; readonly hasFraction: boolean } => {
  const whole = Math.floor(n + 1e-9)
  const frac = n - whole
  if (frac < FRACTION_EPSILON) {
    return { main: String(whole), hasFraction: false }
  }
  if (1 - frac < FRACTION_EPSILON) {
    return { main: String(whole + 1), hasFraction: false }
  }
  let bestGlyph: string | null = null
  let bestDist = FRACTION_EPSILON
  for (const [val, glyph] of displayFractions) {
    const dist = Math.abs(frac - val)
    if (dist < bestDist) {
      bestDist = dist
      bestGlyph = glyph
    }
  }
  if (bestGlyph === null) {
    return { main: formatDecimal(n), hasFraction: false }
  }
  return {
    main: whole === 0 ? bestGlyph : `${whole}${bestGlyph}`,
    hasFraction: true,
  }
}

/**
 * Formats a quantity for display everywhere:
 * - Metric (`g`, `ml`, `kg`, `l`) and `oz`, `lb`: plain numbers.
 * - Spoons, cups and counts (and unit-less): fraction first with bracketed
 *   decimal (≤ 2 decimal places, no trailing zeros) when fractional; whole
 *   numbers have no brackets.
 * - Ranges: `"1½-2 (1.5-2)"` when either end is fractional, `"2-3"` when both are whole.
 */
export const formatQuantity = (
  quantity: QuantityValue | null,
  unit: Unit | null,
): FormattedQuantity | null => {
  if (quantity === null) return null

  if (unit !== null && plainNumberUnits.has(unit)) {
    const main =
      quantity.upTo === null
        ? formatDecimal(quantity.amount)
        : `${formatDecimal(quantity.amount)}-${formatDecimal(quantity.upTo)}`
    return { main, decimal: null }
  }

  const low = formatSingleFraction(quantity.amount)
  if (quantity.upTo === null) {
    return {
      main: low.main,
      decimal: low.hasFraction ? `(${formatDecimal(quantity.amount)})` : null,
    }
  }

  const high = formatSingleFraction(quantity.upTo)
  const main = `${low.main}-${high.main}`
  const decimal =
    low.hasFraction || high.hasFraction
      ? `(${formatDecimal(quantity.amount)}-${formatDecimal(quantity.upTo)})`
      : null
  return { main, decimal }
}

/** Plain-text quantity string, e.g. `"1¾ (1.75)"`, `"250"`, `"1½-2 (1.5-2)"`, `""`. */
export const formatQuantityText = (quantity: QuantityValue | null, unit: Unit | null): string => {
  const formatted = formatQuantity(quantity, unit)
  if (formatted === null) return ""
  return formatted.decimal === null ? formatted.main : `${formatted.main} ${formatted.decimal}`
}

/** Snaps a positive value to nearest whole + {0, ⅛, ¼, ⅓, ½, ⅔, ¾, 1}, with a floor of ⅛. */
const roundFractionUnit = (value: number): number => {
  const whole = Math.floor(value)
  const frac = value - whole
  let best = snapFractions[0] ?? 0
  let bestDist = Infinity
  for (const candidate of snapFractions) {
    const dist = Math.abs(frac - candidate)
    if (dist < bestDist) {
      bestDist = dist
      best = candidate
    }
  }
  const snapped = whole + best
  return Math.max(1 / 8, snapped)
}

/** Rounds g / ml: nearest 1 under 10 (floor 1), 5 under 100, 10 at/above 100. */
const roundSmallMetric = (value: number): number => {
  if (value < 10) return Math.max(1, Math.round(value))
  if (value < 100) return Math.round(value / 5) * 5
  return Math.round(value / 10) * 10
}

/** Rounds kg, l, lb, oz to one decimal place (floor 0.1). */
const roundOneDecimal = (value: number): number => Math.max(0.1, Math.round(value * 10) / 10)

const roundScaledAmount = (value: number, unit: Unit | null): number => {
  if (unit === "g" || unit === "ml") return roundSmallMetric(value)
  if (unit === "kg" || unit === "l" || unit === "lb" || unit === "oz") return roundOneDecimal(value)
  return roundFractionUnit(value)
}

/**
 * Scales a quantity from `baseYield` to `scaledYield` using #25's rounding rules.
 * No-quantity, `pinch` and `handful` do not scale. Unchanged Yield returns the
 * original quantity unrounded.
 */
export const scaleQuantity = (
  quantity: QuantityValue | null,
  unit: Unit | null,
  baseYield: number,
  scaledYield: number,
): QuantityValue | null => {
  if (quantity === null) return null
  if (unit !== null && unscalableUnits.has(unit)) return quantity
  if (baseYield <= 0 || scaledYield <= 0 || baseYield === scaledYield) return quantity

  const factor = scaledYield / baseYield
  const amount = roundScaledAmount(quantity.amount * factor, unit)
  if (quantity.upTo === null) return { amount, upTo: null }

  const upTo = roundScaledAmount(quantity.upTo * factor, unit)
  return { amount, upTo: upTo > amount ? upTo : null }
}
