import { formatQuantity, scaleQuantity } from "@recipe-dock/domain/quantity"
import { unitLabel } from "@recipe-dock/domain/recipe-units"

import type { RecipeContent } from "../lib/api.ts"
import type { YieldScale } from "../lib/recipe-text.ts"

type Ingredient = Pick<RecipeContent["ingredients"][number], "quantity" | "unit" | "name">

/**
 * Renders a formatted quantity (with bracketed decimal smaller and muted, e.g.
 * "1¾ (1.75)") plus optional unit.
 */
export const QuantityDisplay = ({
  quantity,
  unit,
  scale = null,
}: {
  readonly quantity: Ingredient["quantity"]
  readonly unit: Ingredient["unit"]
  readonly scale?: YieldScale | null
}) => {
  const effective =
    scale === null ? quantity : scaleQuantity(quantity, unit, scale.base, scale.scaled)
  const formatted = formatQuantity(effective, unit)
  const uLabel = unit === null ? "" : unitLabel(unit, effective?.upTo ?? effective?.amount ?? null)
  if (formatted === null && uLabel === "") return null

  return (
    <>
      {formatted === null ? null : (
        <>
          <span>{formatted.main}</span>
          {formatted.decimal === null ? null : (
            <>
              {" "}
              <span className="text-[0.8em] text-muted-foreground">{formatted.decimal}</span>
            </>
          )}
        </>
      )}
      {uLabel === "" ? null : (
        <>
          {formatted === null ? null : " "}
          <span>{uLabel}</span>
        </>
      )}
    </>
  )
}

/**
 * Renders an Ingredient line ("1¾ (1.75) tbsp oil", "250 g chicken", "salt to taste")
 * with the bracketed decimal smaller and muted.
 */
export const IngredientLabel = ({
  ingredient,
  scale = null,
}: {
  readonly ingredient: Ingredient
  readonly scale?: YieldScale | null
}) => {
  const hasPrefix = ingredient.quantity !== null || ingredient.unit !== null
  return (
    <>
      {hasPrefix ? (
        <>
          <QuantityDisplay
            quantity={ingredient.quantity}
            unit={ingredient.unit}
            scale={scale}
          />{" "}
        </>
      ) : null}
      <span>{ingredient.name}</span>
    </>
  )
}
