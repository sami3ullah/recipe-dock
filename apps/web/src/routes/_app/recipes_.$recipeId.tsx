import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"

import { TimerDoneOverlay } from "../../components/cook-mode/timer-done.tsx"
import { TimerSheet } from "../../components/cook-mode/timer-sheet.tsx"
import { Comments } from "../../components/engagement/comments.tsx"
import { useLinkedRecipeSheet } from "../../components/linked-recipe-sheet.tsx"
import { RecipeTipsBlock } from "../../components/recipe-body.tsx"
import { RecipeDetailHeader } from "../../components/recipe-detail/recipe-detail-header.tsx"
import {
  DesktopIngredientsCard,
  MobileRecipeLayout,
  ModerationNotice,
  RecipeMetadataStrip,
} from "../../components/recipe-detail/recipe-detail-parts.tsx"
import { RecipeStepsSection } from "../../components/recipe-detail/recipe-steps-section.tsx"
import { useRecipeOverview } from "../../components/recipe-detail/use-recipe-overview.ts"
import { RecipeNotLoaded } from "../../components/recipe-not-available.tsx"
import { ReportSheet, type ReportTarget } from "../../components/report-sheet.tsx"
import { editorContentOf, recipeQuery } from "../../lib/api.ts"
import { toggleIngredientTick } from "../../lib/cook-state.ts"
import { useOnline } from "../../lib/online.ts"
import { useDesktop } from "../../lib/use-desktop.ts"

const useCopyShareLink = (recipeId: string) => {
  const [copiedLink, setCopiedLink] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  const copyShareLink = () => {
    const url = `${window.location.origin}/recipes/${recipeId}`
    void navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopiedLink(true)
        if (timerRef.current !== null) window.clearTimeout(timerRef.current)
        timerRef.current = window.setTimeout(() => setCopiedLink(false), 2500)
        return true
      })
      .catch(() => setCopiedLink(false))
  }

  return { copiedLink, copyShareLink }
}

/**
 * Heirloom Recipe Detail: asymmetric 60/40 countertop split on tablet/desktop
 * with a sticky capped-photo Ingredients card, full-bleed photo + WAI-ARIA
 * Ingredients/Method tabs + sticky Cook Bar on mobile, and Enter to start.
 */
const RecipeOverviewContent = ({ recipeId }: { readonly recipeId: string }) => {
  const online = useOnline()
  const isDesktop = useDesktop()
  const { data, error, isPending } = useQuery(recipeQuery(recipeId))
  const { copiedLink, copyShareLink } = useCopyShareLink(recipeId)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [timerSheetOpen, setTimerSheetOpen] = useState(false)

  const overview = useRecipeOverview({ recipeId, data, online })
  const howToMake = useLinkedRecipeSheet(data?.recipe.title ?? "", overview.scale !== null)

  if (isPending && online) return <p className="text-muted-foreground">Opening recipe...</p>
  if (data === undefined) return <RecipeNotLoaded error={error} />

  const { recipe, author, suggestedVisibility, linkedRecipes } = data
  const content = editorContentOf(recipe)
  const isOwner = suggestedVisibility !== null

  const headerProps = {
    recipe,
    author,
    isOwner,
    canCook: overview.canCook,
    resumeStep: overview.resumeStep,
    stepsCount: overview.stepsCount,
    copiedLink,
    onCopyShareLink: copyShareLink,
    onStartCookMode: overview.startCookMode,
    onReport: () =>
      setReportTarget({
        kind: "recipe",
        id: recipe.id,
        label: recipe.title.trim() === "" ? "this recipe" : recipe.title,
      }),
    soonestTimer: overview.soonestTimer,
    extraTimerCount: overview.extraTimerCount,
    nowMs: overview.nowMs,
    onOpenTimers: () => setTimerSheetOpen(true),
  }

  const ingredientsProps = {
    recipe,
    links: linkedRecipes,
    onHowToMake: howToMake.open,
    scale: overview.scale,
    scaledLine: overview.scaledLine,
    ticked: overview.tickedSet,
    onToggleTick: (id: string) => toggleIngredientTick(recipe.id, id),
  }

  const metadata = (
    <RecipeMetadataStrip
      mealTypes={content.mealTypes}
      cuisines={content.cuisines}
      foodCategories={content.foodCategories}
      tags={content.tags}
    />
  )
  const comments = recipe.state === "published" ? <Comments recipeId={recipe.id} /> : null

  return (
    <article
      className={
        isDesktop
          ? "grid items-start gap-8 md:grid-cols-[minmax(0,1.15fr)_minmax(260px,0.85fr)] lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.95fr)] lg:gap-10"
          : "flex flex-col gap-5"
      }
    >
      {isOwner && recipe.moderatorHiddenAt !== null ? (
        <ModerationNotice reason={recipe.moderatorHideReason} />
      ) : null}

      {isDesktop ? (
        <>
          <div className="flex min-w-0 flex-col gap-7">
            <RecipeDetailHeader {...headerProps} showCookActions />
            <RecipeTipsBlock recipe={recipe} />
            <RecipeStepsSection recipe={recipe} interactiveSteps />
            {metadata}
            {comments}
          </div>
          <DesktopIngredientsCard
            recipe={recipe}
            coverPhotoId={content.coverPhotoId}
            scaledCount={overview.cookState.scaledYield}
            ingredientsProps={ingredientsProps}
          />
        </>
      ) : (
        <MobileRecipeLayout
          recipe={recipe}
          coverPhotoId={content.coverPhotoId}
          ingredientsCount={content.ingredients.length}
          stepsCount={overview.stepsCount}
          scaledCount={overview.cookState.scaledYield}
          canCook={overview.canCook}
          resumeStep={overview.resumeStep}
          onStartCookMode={overview.startCookMode}
          headerProps={headerProps}
          ingredientsProps={ingredientsProps}
          metadata={metadata}
          comments={comments}
        />
      )}

      {howToMake.sheet}
      <TimerSheet
        open={timerSheetOpen}
        onOpenChange={setTimerSheetOpen}
        timers={overview.activeTimers}
        nowMs={overview.nowMs}
      />
      <TimerDoneOverlay timer={overview.doneTimer} nowMs={overview.nowMs} />
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
    </article>
  )
}

const RecipeOverview = () => {
  const { recipeId } = Route.useParams()
  return <RecipeOverviewContent key={recipeId} recipeId={recipeId} />
}

export const Route = createFileRoute("/_app/recipes_/$recipeId")({
  head: () => ({ meta: [{ title: "Recipe - Recipe Dock" }] }),
  component: RecipeOverview,
})
