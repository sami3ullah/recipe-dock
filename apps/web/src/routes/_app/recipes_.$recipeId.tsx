import { buttonVariants } from "@recipe-dock/ui/components/button"
import { Badge } from "@recipe-dock/ui/components/badge"
import { ClockIcon, PenLineIcon, UtensilsIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"

import { PageTitle } from "../../components/app-shell.tsx"
import { MemberLink } from "../../components/member-link.tsx"
import { RecipeNotLoaded } from "../../components/recipe-not-available.tsx"
import {
  CoverPhoto,
  IngredientsSection,
  RecipeTipsSection,
  StepsSection,
  TagList,
} from "../../components/recipe-view.tsx"
import { editorContentOf, recipeQuery } from "../../lib/api.ts"
import { countryName } from "../../lib/countries.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"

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
  const content = editorContentOf(recipe)
  const isOwner = suggestedVisibility !== null
  const meta = [
    { Icon: UtensilsIcon, text: yieldText(recipe.yield) },
    { Icon: ClockIcon, text: timeText(recipe.totalTime) },
  ].filter(({ text }) => text !== "")

  return (
    <article className="flex flex-col gap-6">
      <CoverPhoto
        recipeId={recipe.id}
        photoId={content.coverPhotoId}
        copy="large"
        alt="Cover photo"
        className="aspect-[4/3] w-full rounded-2xl sm:aspect-[16/9]"
      />
      <header className="flex flex-col gap-3">
        {recipe.state === "draft" ? <Badge variant="secondary">Draft</Badge> : null}
        <PageTitle>{recipe.title.trim() === "" ? "Untitled recipe" : recipe.title}</PageTitle>
        {recipe.description === "" ? null : (
          <p className="text-lg text-muted-foreground">{recipe.description}</p>
        )}
        <p className="text-sm text-muted-foreground">
          by <MemberLink memberId={author.id}>{author.displayName}</MemberLink>
          {author.country === null ? null : ` · ${countryName(author.country)}`}
        </p>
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
        <TagList tags={content.tags} />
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

      {content.ingredients.length === 0 ? null : <IngredientsSection content={content} />}
      <RecipeTipsSection content={content} />
      {content.steps.length === 0 ? null : <StepsSection content={content} />}
    </article>
  )
}

export const Route = createFileRoute("/_app/recipes_/$recipeId")({
  head: () => ({ meta: [{ title: "Recipe - Recipe Dock" }] }),
  component: RecipeOverview,
})
