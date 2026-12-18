import { Badge } from "@recipe-dock/ui/components/badge"
import { ChevronLeftIcon } from "@recipe-dock/ui/components/icons"
import { Link } from "@tanstack/react-router"
import type { MouseEvent } from "react"

import { editorContentOf, type Recipe, type RecipeDetail } from "../../lib/api.ts"
import { countryName } from "../../lib/countries.ts"
import { timeText, updatedText, yieldText } from "../../lib/recipe-text.ts"
import type { ActiveTimer } from "../../lib/timer-state.ts"
import { PageTitle } from "../app-shell.tsx"
import { EngagementBar } from "../engagement/engagement-bar.tsx"
import { MemberLink } from "../member-link.tsx"
import { RecipeMenu } from "../recipe-menu.tsx"
import { FacetList, TagList } from "../recipe-view.tsx"
import { OverviewTimerPill, RecipeActionRow } from "./recipe-action-row.tsx"

const SpecsBar = ({
  timeLabel,
  yieldLabel,
  stepsCount,
  updated,
}: {
  readonly timeLabel: string
  readonly yieldLabel: string
  readonly stepsCount: number
  readonly updated: string | null
}) => {
  const items: Array<{ readonly label: string; readonly value: string }> = []
  if (timeLabel !== "") items.push({ label: "Total", value: timeLabel })
  if (yieldLabel !== "") items.push({ label: "Yield", value: yieldLabel })
  if (stepsCount > 0) items.push({ label: "Steps", value: String(stepsCount) })
  if (updated !== null) items.push({ label: "Updated", value: updated })
  if (items.length === 0) return null

  return (
    <dl className="flex flex-wrap items-center gap-x-6 gap-y-2.5 border-y border-border/80 py-3">
      {items.map(({ label, value }) => (
        <div key={label} className="flex flex-col gap-0.5">
          <dt className="text-[11px] font-semibold tracking-[0.07em] text-muted-foreground uppercase">
            {label}
          </dt>
          <dd className="text-sm font-medium text-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Heirloom Recipe Detail header: back link, byline, serif title, specs bar, actions, and facets. */
export const RecipeDetailHeader = ({
  recipe,
  author,
  isOwner,
  canCook,
  resumeStep,
  stepsCount,
  showCookActions,
  copiedLink,
  onCopyShareLink,
  onStartCookMode,
  onReport,
  soonestTimer,
  extraTimerCount,
  nowMs,
  onOpenTimers,
}: {
  readonly recipe: Recipe
  readonly author: RecipeDetail["author"]
  readonly isOwner: boolean
  readonly canCook: boolean
  readonly resumeStep: number
  readonly stepsCount: number
  readonly showCookActions: boolean
  readonly copiedLink: boolean
  readonly onCopyShareLink: () => void
  readonly onStartCookMode: (event: MouseEvent<HTMLElement>, restart?: boolean) => void
  readonly onReport: () => void
  readonly soonestTimer: ActiveTimer | undefined
  readonly extraTimerCount: number
  readonly nowMs: number
  readonly onOpenTimers: () => void
}) => {
  const content = editorContentOf(recipe)
  return (
    <header className="flex flex-col gap-4">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/recipes"
            className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ChevronLeftIcon className="size-4" aria-hidden="true" />
            My Recipes
          </Link>
          {recipe.state === "draft" ? <Badge variant="secondary">Draft</Badge> : null}
        </div>
        {isOwner ? <RecipeMenu recipe={recipe} className="-mr-2" /> : null}
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          by <MemberLink memberId={author.id}>{author.displayName}</MemberLink>
          {author.country === null ? null : ` · ${countryName(author.country)}`}
        </p>
        <PageTitle className="text-3xl leading-[1.12] md:text-4xl lg:text-[2.65rem]">
          {recipe.title.trim() === "" ? "Untitled recipe" : recipe.title}
        </PageTitle>
        {recipe.description === "" ? null : (
          <p className="max-w-prose text-base leading-relaxed text-muted-foreground md:text-lg">
            {recipe.description}
          </p>
        )}
      </div>

      <SpecsBar
        timeLabel={timeText(recipe.totalTime)}
        yieldLabel={yieldText(recipe.yield)}
        stepsCount={stepsCount}
        updated={updatedText(recipe)}
      />

      {soonestTimer === undefined ? null : (
        <OverviewTimerPill
          timer={soonestTimer}
          extraCount={extraTimerCount}
          nowMs={nowMs}
          onOpen={onOpenTimers}
        />
      )}

      <RecipeActionRow
        recipe={recipe}
        isOwner={isOwner}
        canCook={canCook}
        resumeStep={resumeStep}
        showCookActions={showCookActions}
        copiedLink={copiedLink}
        onCopyShareLink={onCopyShareLink}
        onStartCookMode={onStartCookMode}
        onReport={onReport}
      />

      {recipe.state === "published" ? (
        <EngagementBar recipeId={recipe.id} isOwner={isOwner} />
      ) : null}

      <FacetList
        mealTypes={content.mealTypes}
        cuisines={content.cuisines}
        foodCategories={content.foodCategories}
      />
      <TagList tags={content.tags} />
    </header>
  )
}
