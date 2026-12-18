import { Badge } from "@recipe-dock/ui/components/badge"
import { GlobeIcon, LockIcon, UsersIcon } from "@recipe-dock/ui/components/icons"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"

import type { FilteredRecipeSummary } from "../../lib/api.ts"
import { countryName } from "../../lib/countries.ts"
import { timeText, yieldText } from "../../lib/recipe-text.ts"
import { MemberLink } from "../member-link.tsx"
import { CoverPhoto } from "../recipe-view.tsx"

export function formatMinutesLabel(recipe: FilteredRecipeSummary): string {
  if (recipe.totalTime !== null) return timeText(recipe.totalTime)
  if (recipe.totalMinutes === null) return ""
  if (recipe.totalMinutes < 60) return `${recipe.totalMinutes} min`
  const hrs = Math.floor(recipe.totalMinutes / 60)
  const mins = recipe.totalMinutes % 60
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`
}

const VisibilityIcon = ({
  visibility,
}: {
  readonly visibility: FilteredRecipeSummary["visibility"]
}) =>
  visibility === "public" ? (
    <GlobeIcon className="size-3.5 shrink-0" aria-label="Public" />
  ) : visibility === "group" ? (
    <UsersIcon className="size-3.5 shrink-0" aria-label="Groups" />
  ) : (
    <LockIcon className="size-3.5 shrink-0" aria-label="Private" />
  )

/**
 * Borderless Editorial recipe card: 4:3 CoverPhoto (or Hearth Drawing
 * placeholder), optional frosted mobile time pill, quiet uppercase cuisine /
 * shared-by kicker, tight DM Serif Display stretched-link title, and a single
 * quiet metadata line with zero pill soup.
 */
export function EditorialRecipeCard({
  recipe,
  showVisibility = false,
  showSharedBy = false,
  showAuthor = false,
  showAuthorCountry = false,
  action,
}: {
  readonly recipe: FilteredRecipeSummary
  readonly showVisibility?: boolean
  readonly showSharedBy?: boolean
  readonly showAuthor?: boolean
  readonly showAuthorCountry?: boolean
  readonly action?: ReactNode
}) {
  const title = recipe.title.trim() === "" ? "Untitled recipe" : recipe.title
  const isDraft = recipe.state === "draft"
  const yieldLabel = yieldText(recipe.yield)
  const timeLabel = formatMinutesLabel(recipe)
  const kickerParts = [
    recipe.cuisines[0] ?? null,
    showSharedBy && recipe.sharedBy ? `Shared by ${recipe.sharedBy}` : null,
  ].filter((part): part is string => part !== null && part !== "")
  const kicker = kickerParts.join(" · ")

  return (
    <article className="group relative flex flex-col gap-2.5">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-sunken">
        <CoverPhoto
          recipeId={recipe.id}
          photoId={recipe.coverPhotoId}
          copy="small"
          className="rd-card-media h-full w-full"
        />
        {timeLabel !== "" ? (
          <span className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-full bg-black/65 px-2.5 py-0.5 text-xs font-medium text-white tabular-nums backdrop-blur-sm md:hidden">
            {timeLabel}
          </span>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        {kicker !== "" ? (
          <p className="truncate text-[11px] font-semibold tracking-[0.08em] text-brand-text uppercase">
            {kicker}
          </p>
        ) : null}

        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 font-serif text-[1.3rem] leading-[1.2] tracking-[-0.01em] text-foreground">
            {isDraft ? (
              <Link
                to="/recipes/$recipeId/edit"
                params={{ recipeId: recipe.id }}
                className="outline-none after:absolute after:inset-0 hover:text-brand-text focus-visible:underline focus-visible:decoration-primary focus-visible:decoration-2 focus-visible:underline-offset-4"
              >
                {title}
                <span className="sr-only"> (Draft)</span>
              </Link>
            ) : (
              <Link
                to="/recipes/$recipeId"
                params={{ recipeId: recipe.id }}
                className="outline-none after:absolute after:inset-0 hover:text-brand-text focus-visible:underline focus-visible:decoration-primary focus-visible:decoration-2 focus-visible:underline-offset-4"
              >
                {title}
              </Link>
            )}
          </h3>
          {action ? <div className="relative z-10 shrink-0">{action}</div> : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
          {isDraft ? (
            <Badge variant="secondary" className="h-5 px-2 text-[11px]">
              Draft
            </Badge>
          ) : showVisibility ? (
            <VisibilityIcon visibility={recipe.visibility} />
          ) : null}

          {showAuthor ? (
            <span>
              by{" "}
              <MemberLink memberId={recipe.ownerId} className="relative z-10">
                {recipe.authorName}
              </MemberLink>
              {showAuthorCountry && recipe.authorCountry !== null
                ? ` · ${countryName(recipe.authorCountry)}`
                : null}
            </span>
          ) : null}

          {yieldLabel !== "" ? (
            <>
              {showAuthor ? <span aria-hidden="true">·</span> : null}
              <span className="tabular-nums">{yieldLabel}</span>
            </>
          ) : null}

          {timeLabel !== "" ? (
            <span className="hidden tabular-nums md:inline">
              {showAuthor || yieldLabel !== "" ? "· " : ""}
              {timeLabel}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  )
}
