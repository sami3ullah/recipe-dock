import { ShieldAlertIcon } from "@recipe-dock/ui/components/icons"
import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"

import { TimerDoneOverlay } from "../../components/cook-mode/timer-done.tsx"
import { TimerSheet } from "../../components/cook-mode/timer-sheet.tsx"
import { Comments } from "../../components/engagement/comments.tsx"
import { useLinkedRecipeSheet } from "../../components/linked-recipe-sheet.tsx"
import { RecipeIngredientsSection, RecipeTipsBlock } from "../../components/recipe-body.tsx"
import {
  MobileCookBar,
  MobileRecipeTabs,
} from "../../components/recipe-detail/mobile-recipe-tabs.tsx"
import { RecipeDetailHeader } from "../../components/recipe-detail/recipe-detail-header.tsx"
import { RecipeStepsSection } from "../../components/recipe-detail/recipe-steps-section.tsx"
import { useRecipeOverview } from "../../components/recipe-detail/use-recipe-overview.ts"
import { RecipeNotLoaded } from "../../components/recipe-not-available.tsx"
import { CoverPhoto } from "../../components/recipe-view.tsx"
import { ReportSheet, type ReportTarget } from "../../components/report-sheet.tsx"
import { YieldStepper } from "../../components/yield-stepper.tsx"
import { editorContentOf, recipeQuery } from "../../lib/api.ts"
import { setScaledYield, toggleIngredientTick } from "../../lib/cook-state.ts"
import { legal } from "../../lib/legal.ts"
import { useOnline } from "../../lib/online.ts"
import { useDesktop } from "../../lib/use-desktop.ts"

const ModerationNotice = ({ reason }: { readonly reason: string | null }) => (
  <section
    aria-label="Moderation notice"
    className="flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-warning md:col-span-2"
  >
    <ShieldAlertIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
    <div className="flex flex-col gap-1 text-sm">
      <p className="font-medium">Hidden by a Moderator: {reason ?? "Policy violation"}</p>
      <p className="text-foreground/80">
        Only you can see this recipe. You can still edit it and share it privately or with Groups,
        but it cannot be made Public until a Moderator restores it. Questions? Write to{" "}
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
)

const DesktopIngredientsCard = ({
  recipe,
  coverPhotoId,
  scaledCount,
  ingredientsProps,
}: {
  readonly recipe: NonNullable<Parameters<typeof RecipeIngredientsSection>[0]["recipe"]>
  readonly coverPhotoId: string | null
  readonly scaledCount: number | null
  readonly ingredientsProps: Parameters<typeof RecipeIngredientsSection>[0]
}) => (
  <aside className="sticky top-[84px] overflow-hidden rounded-2xl border border-border bg-card">
    <CoverPhoto
      recipeId={recipe.id}
      photoId={coverPhotoId}
      copy="large"
      alt="Cover photo"
      className="aspect-[16/10] max-h-48 w-full overflow-hidden object-cover lg:max-h-60"
    />
    <div className="flex max-h-[calc(100dvh-18rem)] flex-col gap-3 overflow-y-auto overscroll-contain p-5">
      <RecipeIngredientsSection
        {...ingredientsProps}
        headerAddon={
          recipe.yield === null ? null : (
            <YieldStepper
              baseYield={recipe.yield}
              scaledCount={scaledCount}
              onChange={(next) => setScaledYield(recipe.id, next)}
            />
          )
        }
      />
    </div>
  </aside>
)

/**
 * Heirloom Recipe Detail: asymmetric 60/40 countertop split on tablet/desktop
 * with a sticky capped-photo Ingredients card, full-bleed photo + WAI-ARIA
 * Ingredients/Method tabs + sticky Cook Bar on mobile, and Enter to start.
 */
const RecipeOverview = () => {
  const { recipeId } = Route.useParams()
  const online = useOnline()
  const isDesktop = useDesktop()
  const { data, error, isPending } = useQuery(recipeQuery(recipeId))
  const [copiedLink, setCopiedLink] = useState(false)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [timerSheetOpen, setTimerSheetOpen] = useState(false)

  const overview = useRecipeOverview({ recipeId, data, online })
  const howToMake = useLinkedRecipeSheet(data?.recipe.title ?? "", overview.scale !== null)

  if (isPending && online) return <p className="text-muted-foreground">Opening recipe...</p>
  if (data === undefined) return <RecipeNotLoaded error={error} />

  const { recipe, author, suggestedVisibility, linkedRecipes } = data
  const content = editorContentOf(recipe)
  const isOwner = suggestedVisibility !== null
  const handleCopyShareLink = () => {
    const url = `${window.location.origin}/recipes/${recipe.id}`
    void navigator.clipboard.writeText(url).then(
      () => setCopiedLink(true),
      () => setCopiedLink(false),
    )
  }

  const headerProps = {
    recipe,
    author,
    isOwner,
    canCook: overview.canCook,
    resumeStep: overview.resumeStep,
    stepsCount: overview.stepsCount,
    copiedLink,
    onCopyShareLink: handleCopyShareLink,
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
            {recipe.state === "published" ? <Comments recipeId={recipe.id} /> : null}
          </div>

          <DesktopIngredientsCard
            recipe={recipe}
            coverPhotoId={content.coverPhotoId}
            scaledCount={overview.cookState.scaledYield}
            ingredientsProps={ingredientsProps}
          />
        </>
      ) : (
        <>
          <div className="-mx-4 -mt-4 overflow-hidden bg-sunken">
            <CoverPhoto
              recipeId={recipe.id}
              photoId={content.coverPhotoId}
              copy="large"
              alt="Cover photo"
              className="aspect-[4/3] w-full object-cover"
            />
          </div>
          <RecipeDetailHeader {...headerProps} showCookActions={false} />
          <RecipeTipsBlock recipe={recipe} />
          <MobileRecipeTabs
            ingredientsCount={content.ingredients.length}
            stepsCount={overview.stepsCount}
            ingredientsPanel={<RecipeIngredientsSection {...ingredientsProps} />}
            methodPanel={<RecipeStepsSection recipe={recipe} interactiveSteps />}
          />
          {recipe.state === "published" ? <Comments recipeId={recipe.id} /> : null}
          <MobileCookBar
            baseYield={recipe.yield}
            scaledCount={overview.cookState.scaledYield}
            onYieldChange={(next) => setScaledYield(recipe.id, next)}
            canCook={overview.canCook}
            resumeStep={overview.resumeStep}
            onStartCookMode={overview.startCookMode}
          />
        </>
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

export const Route = createFileRoute("/_app/recipes_/$recipeId")({
  head: () => ({ meta: [{ title: "Recipe - Recipe Dock" }] }),
  component: RecipeOverview,
})
