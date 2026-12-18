import { CheckIcon, Link2Icon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import type { ReactNode } from "react"

import { editorContentOf, type LinkedRecipe, type Recipe } from "../lib/api.ts"
import type { YieldScale } from "../lib/recipe-text.ts"
import { IngredientLabel } from "./ingredient-label.tsx"
import { RecipeStepsSection } from "./recipe-detail/recipe-steps-section.tsx"
import { TipNotes } from "./recipe-view.tsx"

export { RecipeStepsSection }

type Ingredient = Recipe["ingredients"][number]

/** Opens a linked Ingredient's Linked Recipe. */
export type HowToMake = (link: LinkedRecipe) => void

const linkOf = (ingredient: Ingredient, links: ReadonlyArray<LinkedRecipe>) =>
  links.find(({ id }) => id === ingredient.linkedRecipeId)

const IngredientRow = ({
  ingredient,
  link,
  scale,
  checked,
  onToggle,
  onHowToMake,
}: {
  readonly ingredient: Ingredient
  readonly link: LinkedRecipe | undefined
  readonly scale: YieldScale | null
  readonly checked: boolean | null
  readonly onToggle: ((ingredientId: string) => void) | undefined
  readonly onHowToMake: HowToMake
}) => {
  const isChecked = checked === true
  const label = (
    <span className="flex flex-col text-left">
      <span className={cn("text-foreground", isChecked && "text-muted-foreground line-through")}>
        <IngredientLabel ingredient={ingredient} scale={scale} muted={isChecked} />
        {ingredient.optional ? <span className="text-muted-foreground"> (optional)</span> : null}
      </span>
      {ingredient.note === "" ? null : (
        <small className="text-sm italic text-muted-foreground">{ingredient.note}</small>
      )}
    </span>
  )

  return (
    <li className="flex items-start justify-between gap-3 py-2.5">
      {checked !== null && onToggle !== undefined ? (
        <label className="relative flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-lg text-left has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
          <input
            type="checkbox"
            checked={checked}
            onChange={() => onToggle(ingredient.id)}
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
          {label}
        </label>
      ) : (
        label
      )}
      {link === undefined ? null : (
        <button
          type="button"
          aria-label={`How to make ${ingredient.name}`}
          onClick={() => onHowToMake(link)}
          className="flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-text underline-offset-4 hover:underline"
        >
          <Link2Icon className="size-3.5" aria-hidden="true" />
          How to make
        </button>
      )}
    </li>
  )
}

const IngredientList = ({
  label,
  ingredients,
  links,
  scale,
  ticked,
  onToggleTick,
  onHowToMake,
}: {
  readonly label: string
  readonly ingredients: ReadonlyArray<Ingredient>
  readonly links: ReadonlyArray<LinkedRecipe>
  readonly scale: YieldScale | null
  readonly ticked: ReadonlySet<string> | undefined
  readonly onToggleTick: ((ingredientId: string) => void) | undefined
  readonly onHowToMake: HowToMake
}) => (
  <ul aria-label={label} className="flex flex-col divide-y divide-border/75">
    {ingredients.map((ingredient) => (
      <IngredientRow
        key={ingredient.id}
        ingredient={ingredient}
        link={linkOf(ingredient, links)}
        scale={scale}
        checked={ticked === undefined ? null : ticked.has(ingredient.id)}
        onToggle={onToggleTick}
        onHowToMake={onHowToMake}
      />
    ))}
  </ul>
)

/** Interactive Ingredients section, composable inside the sticky Heirloom card or mobile tab. */
export const RecipeIngredientsSection = ({
  recipe,
  links,
  onHowToMake,
  scale = null,
  scaledLine = null,
  ticked,
  onToggleTick,
  headingLevel = 2,
  headerAddon,
}: {
  readonly recipe: Recipe
  readonly links: ReadonlyArray<LinkedRecipe>
  readonly onHowToMake: HowToMake
  readonly scale?: YieldScale | null
  readonly scaledLine?: string | null
  readonly ticked?: ReadonlySet<string> | undefined
  readonly onToggleTick?: ((ingredientId: string) => void) | undefined
  readonly headingLevel?: 2 | 3
  readonly headerAddon?: ReactNode
}) => {
  const Heading = headingLevel === 2 ? "h2" : "h3"
  const SubHeading = headingLevel === 2 ? "h3" : "h4"
  const content = editorContentOf(recipe)
  if (content.ingredients.length === 0) return null

  const loose = content.ingredients.filter(({ sectionId }) => sectionId === null)
  const readyCount =
    ticked === undefined ? null : content.ingredients.filter(({ id }) => ticked.has(id)).length

  const list = (label: string, ingredients: ReadonlyArray<Ingredient>) => (
    <IngredientList
      label={label}
      ingredients={ingredients}
      links={links}
      scale={scale}
      ticked={ticked}
      onToggleTick={onToggleTick}
      onHowToMake={onHowToMake}
    />
  )

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <Heading className="font-serif text-2xl">Ingredients</Heading>
        {readyCount === null ? null : (
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {readyCount} of {content.ingredients.length} ready
          </span>
        )}
      </div>
      {headerAddon}
      {scaledLine === null ? null : (
        <p data-testid="scaled-for-line" className="text-sm text-muted-foreground">
          {scaledLine}
        </p>
      )}
      {loose.length === 0 ? null : list("Ingredients", loose)}
      {content.ingredientSections.map((section) => {
        const inSection = content.ingredients.filter(({ sectionId }) => sectionId === section.id)
        return inSection.length === 0 ? null : (
          <div key={section.id} className="flex flex-col gap-1 pt-2">
            <SubHeading className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              {section.name}
            </SubHeading>
            {list(section.name, inSection)}
          </div>
        )
      })}
    </section>
  )
}

/** Recipe-wide Warnings (amber) and Tips callouts. */
export const RecipeTipsBlock = ({
  recipe,
  headingLevel = 2,
}: {
  readonly recipe: Recipe
  readonly headingLevel?: 2 | 3
}) => {
  const Heading = headingLevel === 2 ? "h2" : "h3"
  const content = editorContentOf(recipe)
  if (!content.tips.some(({ text }) => text.trim() !== "")) return null
  return (
    <section className="flex flex-col gap-2.5">
      <Heading className="font-serif text-2xl">Tips</Heading>
      <TipNotes tips={content.tips} label="Recipe tips" />
    </section>
  )
}

/**
 * Full Recipe body (Ingredients, Tips, Steps) used by the Linked Recipe sheet
 * and any compact single-column viewer.
 */
export const RecipeBody = ({
  recipe,
  links,
  onHowToMake,
  scale = null,
  scaledLine = null,
  ticked,
  onToggleTick,
  headingLevel = 2,
}: {
  readonly recipe: Recipe
  readonly links: ReadonlyArray<LinkedRecipe>
  readonly onHowToMake: HowToMake
  readonly scale?: YieldScale | null
  readonly scaledLine?: string | null
  readonly ticked?: ReadonlySet<string>
  readonly onToggleTick?: (ingredientId: string) => void
  readonly headingLevel?: 2 | 3
}) => (
  <>
    <RecipeIngredientsSection
      recipe={recipe}
      links={links}
      onHowToMake={onHowToMake}
      scale={scale}
      scaledLine={scaledLine}
      ticked={ticked}
      onToggleTick={onToggleTick}
      headingLevel={headingLevel}
    />
    <RecipeTipsBlock recipe={recipe} headingLevel={headingLevel} />
    <RecipeStepsSection recipe={recipe} headingLevel={headingLevel} />
  </>
)
