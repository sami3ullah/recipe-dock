import { Button } from "@recipe-dock/ui/components/button"
import { CheckIcon, Link2Icon } from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { cn } from "@recipe-dock/ui/lib/utils"

import type { LinkedRecipe, Recipe } from "../../lib/api.ts"
import type { YieldScale } from "../../lib/recipe-text.ts"
import { IngredientLabel } from "../ingredient-label.tsx"
import type { HowToMake } from "../recipe-body.tsx"

type Ingredient = Recipe["ingredients"][number]

export type BasketTab = "step" | "all"

/**
 * Ingredient basket sheet for Cook Mode, with "This Step (n)" and "All (n)"
 * tabs. Ticks are shared with the Recipe Overview.
 */
export const BasketSheet = ({
  open,
  onOpenChange,
  tab,
  onTabChange,
  stepNumber,
  stepIngredients,
  allIngredients,
  links,
  scale = null,
  scaledLine = null,
  ticked,
  onToggleTick,
  onHowToMake,
  theme,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly tab: BasketTab
  readonly onTabChange: (tab: BasketTab) => void
  readonly stepNumber: number
  readonly stepIngredients: ReadonlyArray<Ingredient>
  readonly allIngredients: ReadonlyArray<Ingredient>
  readonly links: ReadonlyArray<LinkedRecipe>
  readonly scale?: YieldScale | null
  readonly scaledLine?: string | null
  readonly ticked: ReadonlySet<string>
  readonly onToggleTick: (ingredientId: string) => void
  readonly onHowToMake: HowToMake
  readonly theme: "dark" | "light"
}) => {
  const shown = tab === "step" ? stepIngredients : allIngredients
  const heading = tab === "step" && stepNumber > 0 ? `For Step ${stepNumber}` : "Ingredients"

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        data-color-scheme={theme}
        className="mx-auto max-h-[82dvh] max-w-xl overflow-y-auto rounded-t-3xl bg-card text-card-foreground"
      >
        <SheetHeader className="gap-3">
          <div className="flex flex-col gap-0.5">
            <SheetTitle className="font-serif text-2xl">{heading}</SheetTitle>
            {scaledLine === null ? null : (
              <p data-testid="basket-scaled-line" className="text-xs text-muted-foreground">
                {scaledLine}
              </p>
            )}
          </div>
          <div
            role="tablist"
            aria-label="Ingredient basket view"
            className="grid grid-cols-2 gap-1 rounded-xl bg-sunken p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "step"}
              onClick={() => onTabChange("step")}
              className={cn(
                "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                tab === "step"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              This Step ({stepIngredients.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "all"}
              onClick={() => onTabChange("all")}
              className={cn(
                "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                tab === "all"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All ({allIngredients.length})
            </button>
          </div>
        </SheetHeader>

        <div className="px-4 pb-2">
          {shown.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {tab === "step"
                ? "No Ingredients tagged for this Step."
                : "No Ingredients listed for this Recipe."}
            </p>
          ) : (
            <ul aria-label={heading} className="flex flex-col divide-y">
              {shown.map((ingredient) => {
                const checked = ticked.has(ingredient.id)
                const link = links.find(({ id }) => id === ingredient.linkedRecipeId)
                return (
                  <li key={ingredient.id} className="flex items-start justify-between gap-3 py-3">
                    <label className="relative flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-lg text-left has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleTick(ingredient.id)}
                        className="absolute inset-0 cursor-pointer opacity-0"
                      />
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                          checked
                            ? "rd-tick-checked border-primary bg-primary text-primary-foreground"
                            : "border-line-strong bg-transparent",
                        )}
                      >
                        {checked ? <CheckIcon className="size-3 stroke-[3]" /> : null}
                      </span>
                      <span className="flex flex-col">
                        <span className={cn(checked && "text-muted-foreground line-through")}>
                          <IngredientLabel ingredient={ingredient} scale={scale} />
                          {ingredient.optional ? (
                            <span className="text-muted-foreground"> (optional)</span>
                          ) : null}
                        </span>
                        {ingredient.note === "" ? null : (
                          <small className="text-sm text-muted-foreground">{ingredient.note}</small>
                        )}
                      </span>
                    </label>
                    {link === undefined ? null : (
                      <button
                        type="button"
                        aria-label={`How to make ${ingredient.name}`}
                        onClick={() => {
                          onOpenChange(false)
                          onHowToMake(link)
                        }}
                        className="flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-text underline-offset-4 hover:underline"
                      >
                        <Link2Icon className="size-3.5" aria-hidden="true" />
                        How to make
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="px-4 pt-2 pb-4">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={() => onOpenChange(false)}
            className="w-full"
          >
            {stepNumber > 0 ? `Back to Step ${stepNumber}` : "Done"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
