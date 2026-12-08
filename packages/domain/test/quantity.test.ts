import { describe, expect, it } from "vitest"

import {
  formatQuantity,
  formatQuantityText,
  scaleQuantity,
  type QuantityValue,
} from "../src/quantity.ts"
import type { Unit } from "../src/recipe-units.ts"

const q = (amount: number, upTo: number | null = null): QuantityValue => ({ amount, upTo })

describe("formatQuantity / formatQuantityText", () => {
  it.each<{
    readonly label: string
    readonly quantity: QuantityValue | null
    readonly unit: Unit | null
    readonly main: string | null
    readonly decimal: string | null
    readonly text: string
  }>([
    { label: "null quantity", quantity: null, unit: null, main: null, decimal: null, text: "" },
    {
      label: "half cup",
      quantity: q(0.5),
      unit: "cup",
      main: "½",
      decimal: "(0.5)",
      text: "½ (0.5)",
    },
    {
      label: "1.75 tbsp",
      quantity: q(1.75),
      unit: "tbsp",
      main: "1¾",
      decimal: "(1.75)",
      text: "1¾ (1.75)",
    },
    {
      label: "one-third cup",
      quantity: q(1 / 3),
      unit: "cup",
      main: "⅓",
      decimal: "(0.33)",
      text: "⅓ (0.33)",
    },
    {
      label: "two-thirds tsp",
      quantity: q(2 / 3),
      unit: "tsp",
      main: "⅔",
      decimal: "(0.67)",
      text: "⅔ (0.67)",
    },
    {
      label: "one-eighth tsp",
      quantity: q(0.125),
      unit: "tsp",
      main: "⅛",
      decimal: "(0.13)",
      text: "⅛ (0.13)",
    },
    {
      label: "whole number cup has no brackets",
      quantity: q(2),
      unit: "cup",
      main: "2",
      decimal: null,
      text: "2",
    },
    {
      label: "unit-less count fraction",
      quantity: q(4.5),
      unit: null,
      main: "4½",
      decimal: "(4.5)",
      text: "4½ (4.5)",
    },
    {
      label: "unit-less whole count",
      quantity: q(3),
      unit: null,
      main: "3",
      decimal: null,
      text: "3",
    },
    {
      label: "fl oz uses fraction first",
      quantity: q(1.25),
      unit: "fl oz",
      main: "1¼",
      decimal: "(1.25)",
      text: "1¼ (1.25)",
    },
    {
      label: "range with fraction on low end",
      quantity: q(1.5, 2),
      unit: "tsp",
      main: "1½-2",
      decimal: "(1.5-2)",
      text: "1½-2 (1.5-2)",
    },
    {
      label: "range with fractions on both ends",
      quantity: q(0.5, 1.5),
      unit: "cup",
      main: "½-1½",
      decimal: "(0.5-1.5)",
      text: "½-1½ (0.5-1.5)",
    },
    {
      label: "whole-number range has no brackets",
      quantity: q(2, 3),
      unit: "clove",
      main: "2-3",
      decimal: null,
      text: "2-3",
    },
    {
      label: "metric g stays plain number",
      quantity: q(250),
      unit: "g",
      main: "250",
      decimal: null,
      text: "250",
    },
    {
      label: "metric kg stays plain decimal",
      quantity: q(1.5),
      unit: "kg",
      main: "1.5",
      decimal: null,
      text: "1.5",
    },
    {
      label: "metric ml stays plain number",
      quantity: q(125),
      unit: "ml",
      main: "125",
      decimal: null,
      text: "125",
    },
    {
      label: "metric l stays plain decimal",
      quantity: q(0.5),
      unit: "l",
      main: "0.5",
      decimal: null,
      text: "0.5",
    },
    {
      label: "oz stays plain decimal",
      quantity: q(4.5),
      unit: "oz",
      main: "4.5",
      decimal: null,
      text: "4.5",
    },
    {
      label: "lb stays plain decimal",
      quantity: q(1.5),
      unit: "lb",
      main: "1.5",
      decimal: null,
      text: "1.5",
    },
    {
      label: "metric range stays plain numbers",
      quantity: q(1.5, 2),
      unit: "kg",
      main: "1.5-2",
      decimal: null,
      text: "1.5-2",
    },
    {
      label: "non-standard decimal in cups stays plain without invented fraction",
      quantity: q(0.4),
      unit: "cup",
      main: "0.4",
      decimal: null,
      text: "0.4",
    },
  ])("$label", ({ quantity, unit, main, decimal, text }) => {
    const formatted = formatQuantity(quantity, unit)
    expect(formatted).toEqual(main === null ? null : { main, decimal })
    expect(formatQuantityText(quantity, unit)).toBe(text)
  })
})

const round6 = (n: number) => Math.round(n * 1e6) / 1e6
const normalizeQuantity = (val: QuantityValue | null) =>
  val === null
    ? null
    : { amount: round6(val.amount), upTo: val.upTo === null ? null : round6(val.upTo) }

describe("scaleQuantity", () => {
  it.each<{
    readonly label: string
    readonly quantity: QuantityValue | null
    readonly unit: Unit | null
    readonly base: number
    readonly scaled: number
    readonly expected: QuantityValue | null
    readonly formatted: string
  }>([
    {
      label: "no-quantity does not scale",
      quantity: null,
      unit: null,
      base: 4,
      scaled: 8,
      expected: null,
      formatted: "",
    },
    {
      label: "pinch does not scale",
      quantity: q(1),
      unit: "pinch",
      base: 4,
      scaled: 8,
      expected: q(1),
      formatted: "1",
    },
    {
      label: "handful does not scale",
      quantity: q(2),
      unit: "handful",
      base: 4,
      scaled: 8,
      expected: q(2),
      formatted: "2",
    },
    {
      label: "unchanged Yield keeps original unrounded",
      quantity: q(0.4),
      unit: "cup",
      base: 4,
      scaled: 4,
      expected: q(0.4),
      formatted: "0.4",
    },
    {
      label: "3/4 tsp from 4 to 3 snaps to 1/2 tsp (#25 example)",
      quantity: q(0.75),
      unit: "tsp",
      base: 4,
      scaled: 3,
      expected: q(0.5),
      formatted: "½ (0.5)",
    },
    {
      label: "1 3/4 doubled -> 3 1/2 (#25 example)",
      quantity: q(1.75),
      unit: "tbsp",
      base: 4,
      scaled: 8,
      expected: q(3.5),
      formatted: "3½ (3.5)",
    },
    {
      label: "3 eggs x 1.5 -> 4 1/2 eggs (#25 example)",
      quantity: q(3),
      unit: null,
      base: 4,
      scaled: 6,
      expected: q(4.5),
      formatted: "4½ (4.5)",
    },
    {
      label: "tiny spoon amount floors at 1/8, never 0",
      quantity: q(0.25),
      unit: "tsp",
      base: 8,
      scaled: 1,
      expected: q(0.125),
      formatted: "⅛ (0.13)",
    },
    {
      label: "1 cup from 3 to 1 snaps to 1/3 cup",
      quantity: q(1),
      unit: "cup",
      base: 3,
      scaled: 1,
      expected: q(1 / 3),
      formatted: "⅓ (0.33)",
    },
    {
      label: "1 cup from 3 to 2 snaps to 2/3 cup",
      quantity: q(1),
      unit: "cup",
      base: 3,
      scaled: 2,
      expected: q(2 / 3),
      formatted: "⅔ (0.67)",
    },
    {
      label: "no unit conversion: 8 tsp doubled stays 16 tsp",
      quantity: q(8),
      unit: "tsp",
      base: 4,
      scaled: 8,
      expected: q(16),
      formatted: "16",
    },
    {
      label: "range scales at both ends: 2-3 doubled -> 4-6",
      quantity: q(2, 3),
      unit: "clove",
      base: 4,
      scaled: 8,
      expected: q(4, 6),
      formatted: "4-6",
    },
    {
      label: "range with fractions: 1-2 from 4 to 6 -> 1.5-3",
      quantity: q(1, 2),
      unit: "cup",
      base: 4,
      scaled: 6,
      expected: q(1.5, 3),
      formatted: "1½-3 (1.5-3)",
    },
    {
      label: "g under 10 rounds to nearest 1",
      quantity: q(5),
      unit: "g",
      base: 4,
      scaled: 3,
      expected: q(4),
      formatted: "4",
    },
    {
      label: "g very small floors at 1, never 0",
      quantity: q(1),
      unit: "g",
      base: 10,
      scaled: 1,
      expected: q(1),
      formatted: "1",
    },
    {
      label: "g under 100 rounds to nearest 5",
      quantity: q(50),
      unit: "g",
      base: 4,
      scaled: 3,
      expected: q(40),
      formatted: "40",
    },
    {
      label: "ml at/above 100 rounds to nearest 10",
      quantity: q(250),
      unit: "ml",
      base: 4,
      scaled: 3,
      expected: q(190),
      formatted: "190",
    },
    {
      label: "kg rounds to 1 decimal",
      quantity: q(1),
      unit: "kg",
      base: 3,
      scaled: 1,
      expected: q(0.3),
      formatted: "0.3",
    },
    {
      label: "l rounds to 1 decimal",
      quantity: q(1.5),
      unit: "l",
      base: 4,
      scaled: 3,
      expected: q(1.1),
      formatted: "1.1",
    },
    {
      label: "lb rounds to 1 decimal",
      quantity: q(2),
      unit: "lb",
      base: 3,
      scaled: 2,
      expected: q(1.3),
      formatted: "1.3",
    },
    {
      label: "oz rounds to 1 decimal",
      quantity: q(5),
      unit: "oz",
      base: 3,
      scaled: 2,
      expected: q(3.3),
      formatted: "3.3",
    },
  ])("$label", ({ quantity, unit, base, scaled, expected, formatted }) => {
    const result = scaleQuantity(quantity, unit, base, scaled)
    expect(normalizeQuantity(result)).toEqual(normalizeQuantity(expected))
    expect(formatQuantityText(result, unit)).toBe(formatted)
  })
})
