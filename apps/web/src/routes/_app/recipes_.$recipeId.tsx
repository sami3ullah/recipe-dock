import { buttonVariants } from "@recipe-dock/ui/components/button"
import { Badge } from "@recipe-dock/ui/components/badge"
import { ClockIcon, PenLineIcon, UtensilsIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { Comments } from "../../components/engagement/comments.tsx"
import { EngagementBar } from "../../components/engagement/engagement-bar.tsx"
import { MemberLink } from "../../components/member-link.tsx"
import { RecipeMenu } from "../../components/recipe-menu.tsx"
import { RecipeNotLoaded } from "../../components/recipe-not-available.tsx"
import { type Recipe, recipeQuery } from "../../lib/api.ts"
import { countryName } from "../../lib/countries.ts"
import { ingredientText, timeText, updatedText, yieldText } from "../../lib/recipe-text.ts"

type Ingredient = Recipe["ingredients"][number]

const IngredientList = ({
  label,
  ingredients,
}: {
  readonly label: string
  readonly ingredients: ReadonlyArray<Ingredient>
}) => (
  <ul aria-label={label} className="flex flex-col divide-y">
    {ingredients.map((ingredient) => (
      <li key={ingredient.id} className="flex flex-col py-2.5">
        <span>
          {ingredientText(ingredient)}
          {ingredient.optional ? <span className="text-muted-foreground"> (optional)</span> : null}
        </span>
        {ingredient.note === "" ? null : (
          <small className="text-sm text-muted-foreground">{ingredient.note}</small>
        )}
      </li>
    ))}
  </ul>
)

/** Ingredients outside any Section first, then each Ingredient Section under its heading. */
const Ingredients = ({ recipe }: { readonly recipe: Recipe }) => {
  const loose = recipe.ingredients.filter(({ sectionId }) => sectionId === null)
  return (
    <section aria-labelledby="ingredients-heading" className="flex flex-col gap-2">
      <h2 id="ingredients-heading" className="font-serif text-2xl">
        Ingredients
      </h2>
      {loose.length === 0 ? null : <IngredientList label="Ingredients" ingredients={loose} />}
      {recipe.ingredientSections.map((section) => {
        const inSection = recipe.ingredients.filter(({ sectionId }) => sectionId === section.id)
        return inSection.length === 0 ? null : (
          <div key={section.id} className="flex flex-col gap-1 pt-2">
            <h3 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
              {section.name}
            </h3>
            <IngredientList label={section.name} ingredients={inSection} />
          </div>
        )
      })}
    </section>
  )
}

/**
 * The Recipe Overview: the whole Recipe at a glance. Cook Mode, scaling and
 * the Ingredient checklist build on it later.
 */
const RecipeOverview = () => {
  const { recipeId } = Route.useParams()
  const { data, error, isPending } = useQuery(recipeQuery(recipeId))

  if (isPending) return <p className="text-muted-foreground">Opening recipe...</p>
  if (data === undefined) return <RecipeNotLoaded error={error} />

  const { recipe, author, suggestedVisibility } = data
  const isOwner = suggestedVisibility !== null
  const meta = [
    { Icon: UtensilsIcon, text: yieldText(recipe.yield) },
    { Icon: ClockIcon, text: timeText(recipe.totalTime) },
  ].filter(({ text }) => text !== "")

  const updated = updatedText(recipe)

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        {recipe.state === "draft" || isOwner ? (
          <div className="flex min-h-9 items-center justify-between gap-3">
            {recipe.state === "draft" ? <Badge variant="secondary">Draft</Badge> : <span />}
            {isOwner ? <RecipeMenu recipe={recipe} className="-mr-2" /> : null}
          </div>
        ) : null}
        <PageTitle>{recipe.title.trim() === "" ? "Untitled recipe" : recipe.title}</PageTitle>
        {recipe.description === "" ? null : (
          <p className="text-lg text-muted-foreground">{recipe.description}</p>
        )}
        <p className="text-sm text-muted-foreground">
          by <MemberLink memberId={author.id}>{author.displayName}</MemberLink>
          {author.country === null ? null : ` · ${countryName(author.country)}`}
        </p>
        {updated === null ? null : <p className="text-sm text-muted-foreground">{updated}</p>}
        {meta.length === 0 ? null : (
          <ul aria-label="At a glance" className="flex flex-wrap gap-x-5 gap-y-1">
            {meta.map(({ Icon, text }) => (
              <li key={text} className="flex items-center gap-1.5">
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        )}
        {isOwner ? (
          <div>
            <Link
              to="/recipes/$recipeId/edit"
              params={{ recipeId: recipe.id }}
              search={{ screen: recipe.state === "draft" ? "review" : "name" }}
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 gap-2 px-4")}
            >
              <PenLineIcon className="size-4" />
              {recipe.state === "draft" ? "Carry on writing" : "Edit"}
            </Link>
          </div>
        ) : null}
      </header>

      {recipe.state === "published" ? (
        <EngagementBar recipeId={recipe.id} isOwner={isOwner} />
      ) : null}

      {recipe.ingredients.length === 0 ? null : <Ingredients recipe={recipe} />}

      {recipe.steps.length === 0 ? null : (
        <section aria-labelledby="steps-heading" className="flex flex-col gap-3">
          <h2 id="steps-heading" className="font-serif text-2xl">
            Steps
          </h2>
          <ol aria-label="Steps" className="flex flex-col gap-4">
            {recipe.steps.map((step, i) => (
              <li key={step.id} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                >
                  {i + 1}
                </span>
                <p className="font-serif text-lg leading-snug">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {recipe.state === "published" ? <Comments recipeId={recipe.id} /> : null}
    </article>
  )
}

export const Route = createFileRoute("/_app/recipes_/$recipeId")({
  head: () => ({ meta: [{ title: "Recipe - Recipe Dock" }] }),
  component: RecipeOverview,
})
