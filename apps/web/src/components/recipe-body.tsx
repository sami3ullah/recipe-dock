import { Link2Icon } from "@recipe-dock/ui/components/icons"

import { editorContentOf, type LinkedRecipe, type Recipe } from "../lib/api.ts"
import { ingredientText } from "../lib/recipe-text.ts"
import { TipNotes } from "./recipe-view.tsx"

type Ingredient = Recipe["ingredients"][number]

/** Opens a linked Ingredient's Linked Recipe. */
export type HowToMake = (link: LinkedRecipe) => void

const linkOf = (ingredient: Ingredient, links: ReadonlyArray<LinkedRecipe>) =>
  links.find(({ id }) => id === ingredient.linkedRecipeId)

const IngredientList = ({
  label,
  ingredients,
  links,
  onHowToMake,
}: {
  readonly label: string
  readonly ingredients: ReadonlyArray<Ingredient>
  readonly links: ReadonlyArray<LinkedRecipe>
  readonly onHowToMake: HowToMake
}) => (
  <ul aria-label={label} className="flex flex-col divide-y">
    {ingredients.map((ingredient) => {
      const link = linkOf(ingredient, links)
      return (
        <li key={ingredient.id} className="flex items-start justify-between gap-3 py-2.5">
          <span className="flex flex-col">
            <span>
              {ingredientText(ingredient)}
              {ingredient.optional ? (
                <span className="text-muted-foreground"> (optional)</span>
              ) : null}
            </span>
            {ingredient.note === "" ? null : (
              <small className="text-sm text-muted-foreground">{ingredient.note}</small>
            )}
          </span>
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
    })}
  </ul>
)

/**
 * A Recipe's Ingredients (loose ones first, then each Ingredient Section
 * under its heading) and Steps, as the Recipe Overview and the Linked
 * Recipe sheet show them. A linked Ingredient offers "How to make" when the
 * viewer sees its link.
 */
export const RecipeBody = ({
  recipe,
  links,
  onHowToMake,
  headingLevel = 2,
}: {
  readonly recipe: Recipe
  readonly links: ReadonlyArray<LinkedRecipe>
  readonly onHowToMake: HowToMake
  readonly headingLevel?: 2 | 3
}) => {
  const Heading = headingLevel === 2 ? "h2" : "h3"
  const SubHeading = headingLevel === 2 ? "h3" : "h4"
  const content = editorContentOf(recipe)
  const loose = content.ingredients.filter(({ sectionId }) => sectionId === null)
  const list = (label: string, ingredients: ReadonlyArray<Ingredient>) => (
    <IngredientList
      label={label}
      ingredients={ingredients}
      links={links}
      onHowToMake={onHowToMake}
    />
  )
  return (
    <>
      {content.ingredients.length === 0 ? null : (
        <section className="flex flex-col gap-2">
          <Heading className="font-serif text-2xl">Ingredients</Heading>
          {loose.length === 0 ? null : list("Ingredients", loose)}
          {content.ingredientSections.map((section) => {
            const inSection = content.ingredients.filter(
              ({ sectionId }) => sectionId === section.id,
            )
            return inSection.length === 0 ? null : (
              <div key={section.id} className="flex flex-col gap-1 pt-2">
                <SubHeading className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                  {section.name}
                </SubHeading>
                {list(section.name, inSection)}
              </div>
            )
          })}
        </section>
      )}

      {content.tips.some(({ text }) => text.trim() !== "") ? (
        <section className="flex flex-col gap-2">
          <Heading className="font-serif text-2xl">Tips</Heading>
          <TipNotes tips={content.tips} label="Recipe tips" />
        </section>
      ) : null}

      {content.steps.length === 0 ? null : (
        <section className="flex flex-col gap-3">
          <Heading className="font-serif text-2xl">Steps</Heading>
          <ol aria-label="Steps" className="flex flex-col gap-4">
            {content.steps.map((step, i) => (
              <li key={step.id} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                >
                  {i + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <p className="font-serif text-lg leading-snug">{step.text}</p>
                  <TipNotes tips={step.tips} label={`Tips for step ${i + 1}`} />
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  )
}
