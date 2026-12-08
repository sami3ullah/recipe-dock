import { Badge } from "@recipe-dock/ui/components/badge"
import { Button, buttonVariants } from "@recipe-dock/ui/components/button"
import {
  ClockIcon,
  FlagIcon,
  Link2Icon,
  PenLineIcon,
  ShieldAlertIcon,
  UtensilsIcon,
} from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { Comments } from "../../components/engagement/comments.tsx"
import { EngagementBar } from "../../components/engagement/engagement-bar.tsx"
import { useLinkedRecipeSheet } from "../../components/linked-recipe-sheet.tsx"
import { MemberLink } from "../../components/member-link.tsx"
import { RecipeBody } from "../../components/recipe-body.tsx"
import { RecipeMenu } from "../../components/recipe-menu.tsx"
import { RecipeNotLoaded } from "../../components/recipe-not-available.tsx"
import { CoverPhoto, TagList } from "../../components/recipe-view.tsx"
import { ReportSheet, type ReportTarget } from "../../components/report-sheet.tsx"
import { editorContentOf, recipeQuery } from "../../lib/api.ts"
import { countryName } from "../../lib/countries.ts"
import { legal } from "../../lib/legal.ts"
import { timeText, updatedText, yieldText } from "../../lib/recipe-text.ts"

/**
 * The Recipe Overview: the whole Recipe at a glance. Cook Mode, scaling and
 * the Ingredient checklist build on it later.
 */
const RecipeOverview = () => {
  const { recipeId } = Route.useParams()
  const { data, error, isPending } = useQuery(recipeQuery(recipeId))
  const howToMake = useLinkedRecipeSheet(data?.recipe.title ?? "")
  const [copiedLink, setCopiedLink] = useState(false)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)

  if (isPending) return <p className="text-muted-foreground">Opening recipe...</p>
  if (data === undefined) return <RecipeNotLoaded error={error} />

  const { recipe, author, suggestedVisibility, linkedRecipes } = data
  const content = editorContentOf(recipe)
  const isOwner = suggestedVisibility !== null
  const canReportRecipe =
    !isOwner &&
    recipe.state === "published" &&
    recipe.visibility === "public" &&
    recipe.moderatorHiddenAt === null
  const meta = [
    { Icon: UtensilsIcon, text: yieldText(recipe.yield) },
    { Icon: ClockIcon, text: timeText(recipe.totalTime) },
  ].filter(({ text }) => text !== "")

  const updated = updatedText(recipe)

  return (
    <article className="flex flex-col gap-6">
      {isOwner && recipe.moderatorHiddenAt !== null ? (
        <section
          aria-label="Moderation notice"
          className="flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-warning"
        >
          <ShieldAlertIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1 text-sm">
            <p className="font-medium">
              Hidden by a Moderator: {recipe.moderatorHideReason ?? "Policy violation"}
            </p>
            <p className="text-foreground/80">
              Only you can see this recipe. You can still edit it and share it privately or with
              Groups, but it cannot be made Public until a Moderator restores it. Questions? Write
              to{" "}
              <a
                href={`mailto:${legal.contactEmail}`}
                className="font-medium underline underline-offset-4"
              >
                {legal.contactEmail}
              </a>
              .
            </p>
          </div>
        </section>
      ) : null}
      <CoverPhoto
        recipeId={recipe.id}
        photoId={content.coverPhotoId}
        copy="large"
        alt="Cover photo"
        className="aspect-[4/3] w-full rounded-2xl sm:aspect-[16/9]"
      />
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
        <TagList tags={content.tags} />
        <div className="flex flex-wrap gap-2">
          {isOwner ? (
            <Link
              to="/recipes/$recipeId/edit"
              params={{ recipeId: recipe.id }}
              search={{ screen: recipe.state === "draft" ? "review" : "name" }}
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 gap-2 px-4")}
            >
              <PenLineIcon className="size-4" />
              {recipe.state === "draft" ? "Carry on writing" : "Edit"}
            </Link>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-10 gap-2 px-4"
            onClick={() => {
              const url = `${window.location.origin}/recipes/${recipe.id}`
              void navigator.clipboard.writeText(url).then(
                () => setCopiedLink(true),
                () => setCopiedLink(false),
              )
            }}
          >
            <Link2Icon className="size-4" />
            {copiedLink ? "Link copied" : "Copy share link"}
          </Button>
          {canReportRecipe ? (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="h-10 gap-2 px-3 text-muted-foreground"
              onClick={() =>
                setReportTarget({
                  kind: "recipe",
                  id: recipe.id,
                  label: recipe.title.trim() === "" ? "this recipe" : recipe.title,
                })
              }
            >
              <FlagIcon className="size-4" />
              Report
            </Button>
          ) : null}
        </div>
      </header>

      {recipe.state === "published" ? (
        <EngagementBar recipeId={recipe.id} isOwner={isOwner} />
      ) : null}

      <RecipeBody recipe={recipe} links={linkedRecipes} onHowToMake={howToMake.open} />
      {howToMake.sheet}

      {recipe.state === "published" ? <Comments recipeId={recipe.id} /> : null}
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
    </article>
  )
}

export const Route = createFileRoute("/_app/recipes_/$recipeId")({
  head: () => ({ meta: [{ title: "Recipe - Recipe Dock" }] }),
  component: RecipeOverview,
})
