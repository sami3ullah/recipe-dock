/**
 * How a Recipe's parts read on screen. `amountText` stays plain decimal for
 * editor form inputs; display surfaces use fraction-first formatting via
 * `formatQuantity` / `formatQuantityText` and `<IngredientLabel>`.
 */
import { formatQuantityText, scaleQuantity } from "@recipe-dock/domain/quantity"
import { totalTimeLabel } from "@recipe-dock/domain/recipe-total-time"
import { type Unit, unitLabel, units } from "@recipe-dock/domain/recipe-units"

import type { RecipeContent } from "./api.ts"

type Quantity = NonNullable<RecipeContent["ingredients"][number]["quantity"]>
type Ingredient = Pick<RecipeContent["ingredients"][number], "quantity" | "unit" | "name">
type Yield = NonNullable<RecipeContent["yield"]>

export interface YieldScale {
  readonly base: number
  readonly scaled: number
}

const known: ReadonlySet<string> = new Set(units)
export const isUnit = (value: string): value is Unit => known.has(value)

const decimal = (n: number) => String(Math.round(n * 1000) / 1000)

/** Plain decimal for editor inputs and dropdowns: "250", "0.5", "2-3". */
export const amountText = (quantity: Quantity | null): string =>
  quantity === null
    ? ""
    : quantity.upTo === null
      ? decimal(quantity.amount)
      : `${decimal(quantity.amount)}-${decimal(quantity.upTo)}`

/** "250 g chicken", "1¾ (1.75) tbsp oil", "2-3 cloves garlic", "salt to taste". */
export const ingredientText = (
  { quantity, unit, name }: Ingredient,
  scale: YieldScale | null = null,
): string => {
  const effective =
    scale === null ? quantity : scaleQuantity(quantity, unit, scale.base, scale.scaled)
  return [
    formatQuantityText(effective, unit),
    unit === null ? "" : unitLabel(unit, effective?.upTo ?? effective?.amount ?? null),
    name,
  ]
    .filter((part) => part !== "")
    .join(" ")
}

const singular: Readonly<Record<string, string>> = {
  servings: "serving",
  pieces: "piece",
  sandwiches: "sandwich",
  pizzas: "pizza",
  jars: "jar",
  loaves: "loaf",
  cups: "cup",
}

/** "4 servings", "1 serving", "2 pizzas". */
export const yieldText = (y: RecipeContent["yield"]): string =>
  y === null ? "" : `${y.count} ${y.count === 1 ? (singular[y.noun] ?? y.noun) : y.noun}`

/** "For 6 sandwiches · Recipe makes 4". */
export const scaledForLine = (baseYield: Yield, scaledCount: number): string =>
  `For ${yieldText({ count: scaledCount, noun: baseYield.noun })} · Recipe makes ${baseYield.count}`

export const timeText = (minutes: number | null): string =>
  minutes === null ? "" : totalTimeLabel(minutes)

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
})

/** "3 Jan 2027". */
export const dateText = (millis: number): string => dateFormat.format(millis)

/**
 * "Updated 3 Jan 2027" once a Published Recipe has changed since it was
 * first published, else null.
 */
export const updatedText = ({
  state,
  firstPublishedAt,
  updatedAt,
}: {
  readonly state: "draft" | "published"
  readonly firstPublishedAt: number | null
  readonly updatedAt: number
}): string | null =>
  state === "published" && firstPublishedAt !== null && updatedAt > firstPublishedAt
    ? `Updated ${dateText(updatedAt)}`
    : null
