import { formatQuantity, scaleQuantity } from "@recipe-dock/domain/quantity"
import { unitLabel } from "@recipe-dock/domain/recipe-units"
import { cn } from "@recipe-dock/ui/lib/utils"

import type { RecipeContent } from "../lib/api.ts"
import type { YieldScale } from "../lib/recipe-text.ts"

type Ingredient = Pick<RecipeContent["ingredients"][number], "quantity" | "unit" | "name">

/**
 * Renders a formatted quantity (with bracketed decimal smaller and muted, e.g.
 * "1¾ (1.75)") plus optional unit, tinted in terracotta `--brand-text` for
 * arm's-length scanning.
 */
export const QuantityDisplay = ({
  quantity,
  unit,
  scale = null,
  muted = false,
}: {
  readonly quantity: Ingredient["quantity"]
  readonly unit: Ingredient["unit"]
  readonly scale?: YieldScale | null
  readonly muted?: boolean
}) => {
  const effective =
    scale === null ? quantity : scaleQuantity(quantity, unit, scale.base, scale.scaled)
  const formatted = formatQuantity(effective, unit)
  const uLabel = unit === null ? "" : unitLabel(unit, effective?.upTo ?? effective?.amount ?? null)
  if (formatted === null && uLabel === "") return null

  return (
    <span
      className={cn("font-bold tabular-nums", muted ? "text-muted-foreground" : "text-brand-text")}
    >
      {formatted === null ? null : (
        <>
          <span>{formatted.main}</span>
          {formatted.decimal === null ? null : (
            <>
              {" "}
              <span className="text-[0.8em] font-medium text-muted-foreground">
                {formatted.decimal}
              </span>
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
    </span>
  )
}

/**
 * Renders an Ingredient line ("1¾ (1.75) tbsp oil", "250 g chicken", "salt to taste")
 * with terracotta-tinted bold tabular quantities and regular ingredient names.
 */
export const IngredientLabel = ({
  ingredient,
  scale = null,
  muted = false,
}: {
  readonly ingredient: Ingredient
  readonly scale?: YieldScale | null
  readonly muted?: boolean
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
            muted={muted}
          />{" "}
        </>
      ) : null}
      <span className="font-normal">{ingredient.name}</span>
    </>
  )
}
