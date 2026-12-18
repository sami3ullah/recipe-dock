import { formatCountdown } from "@recipe-dock/domain/step-timers"
import { Badge } from "@recipe-dock/ui/components/badge"
import { Button, buttonVariants } from "@recipe-dock/ui/components/button"
import {
  ChevronDownIcon,
  ClockIcon,
  FlagIcon,
  Link2Icon,
  PenLineIcon,
  PlayIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
} from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router"
import { type MouseEvent, useCallback, useEffect, useMemo, useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { TimerDoneOverlay } from "../../components/cook-mode/timer-done.tsx"
import { TimerSheet } from "../../components/cook-mode/timer-sheet.tsx"
import { Comments } from "../../components/engagement/comments.tsx"
import { EngagementBar } from "../../components/engagement/engagement-bar.tsx"
import { useLinkedRecipeSheet } from "../../components/linked-recipe-sheet.tsx"
import { MemberLink } from "../../components/member-link.tsx"
import { RecipeBody } from "../../components/recipe-body.tsx"
import { RecipeMenu } from "../../components/recipe-menu.tsx"
import { RecipeNotLoaded } from "../../components/recipe-not-available.tsx"
import { CoverPhoto, FacetList, TagList } from "../../components/recipe-view.tsx"
import { ReportSheet, type ReportTarget } from "../../components/report-sheet.tsx"
import { showToast } from "../../components/undo-toast.tsx"
import { YieldStepper } from "../../components/yield-stepper.tsx"
import { editorContentOf, recipeQuery } from "../../lib/api.ts"
import {
  setCookRevealOrigin,
  setCookStep,
  setScaledYield,
  toggleIngredientTick,
  useCookRecipeState,
} from "../../lib/cook-state.ts"
import { countryName } from "../../lib/countries.ts"
import { recordInstallOverviewOpened } from "../../lib/install-prompt.ts"
import { legal } from "../../lib/legal.ts"
import { recordRecipeOpened } from "../../lib/offline-cache.ts"
import { OFFLINE_WRITE_MESSAGE, useOnline } from "../../lib/online.ts"
import { scaledForLine, timeText, updatedText, type YieldScale } from "../../lib/recipe-text.ts"
import { remainingMsOf, useActiveTimers, useTimerClock } from "../../lib/timer-state.ts"

const isInteractiveTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return (
    target.closest("input, textarea, select, button, a, [role='dialog'], [role='checkbox']") !==
    null
  )
}

/**
 * The Recipe Overview: the whole Recipe at a glance, with an interactive
 * Ingredient checklist, two columns on tablet/desktop with a compact Start
 * button, a sticky "Ready to cook?" card on phone, and Enter to start.
 */
const RecipeOverview = () => {
  const { recipeId } = Route.useParams()
  const navigate = useNavigate()
  const router = useRouter()
  const queryClient = useQueryClient()
  const online = useOnline()
  const { data, error, isPending } = useQuery(recipeQuery(recipeId))
  const [copiedLink, setCopiedLink] = useState(false)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [timerSheetOpen, setTimerSheetOpen] = useState(false)
  const cookState = useCookRecipeState(recipeId)

  const baseYield = data?.recipe.yield ?? null
  const scale: YieldScale | null =
    baseYield !== null &&
    cookState.scaledYield !== null &&
    cookState.scaledYield !== baseYield.count
      ? { base: baseYield.count, scaled: cookState.scaledYield }
      : null
  const scaledLine =
    baseYield !== null && scale !== null ? scaledForLine(baseYield, scale.scaled) : null
  const howToMake = useLinkedRecipeSheet(data?.recipe.title ?? "", scale !== null)

  const activeTimers = useActiveTimers()
  const nowMs = useTimerClock(activeTimers.length > 0)
  const runningOrPaused = useMemo(
    () =>
      activeTimers
        .filter((t) => t.status === "running" || t.status === "paused")
        .toSorted((a, b) => remainingMsOf(a, nowMs) - remainingMsOf(b, nowMs)),
    [activeTimers, nowMs],
  )
  const soonestTimer = runningOrPaused[0]
  const doneTimer = useMemo(
    () => activeTimers.find((t) => t.status === "checking" || t.status === "done"),
    [activeTimers],
  )

  useEffect(() => {
    if (data !== undefined) {
      recordRecipeOpened(queryClient, data)
      recordInstallOverviewOpened()
      if (online) {
        void router.preloadRoute({ to: "/recipes/$recipeId/cook", params: { recipeId } })
      }
    }
  }, [data, online, queryClient, recipeId, router])

  const tickedSet = useMemo(() => new Set(cookState.ticked), [cookState.ticked])
  const stepsCount = data === undefined ? 0 : editorContentOf(data.recipe).steps.length
  const canCook = stepsCount > 0
  const resumeStep = cookState.step > 0 && cookState.step <= stepsCount ? cookState.step : 0

  const startCookMode = useCallback(
    (event?: MouseEvent<HTMLElement>, restart = false) => {
      if (!canCook) return
      if (restart) setCookStep(recipeId, 0)
      if (event !== undefined) {
        setCookRevealOrigin({ x: event.clientX, y: event.clientY })
      } else if (typeof window !== "undefined") {
        setCookRevealOrigin({ x: window.innerWidth / 2, y: window.innerHeight / 2 })
      }
      void navigate({ to: "/recipes/$recipeId/cook", params: { recipeId } })
    },
    [canCook, navigate, recipeId],
  )

  // Enter starts cooking from the Recipe Overview.
  useEffect(() => {
    if (!canCook) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "Enter" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return
      }
      if (isInteractiveTarget(event.target)) return
      if (document.querySelector("[role='dialog']") !== null) return
      event.preventDefault()
      startCookMode(undefined, false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [canCook, startCookMode])

  if (isPending && online) return <p className="text-muted-foreground">Opening recipe...</p>
  if (data === undefined) return <RecipeNotLoaded error={error} />

  const { recipe, author, suggestedVisibility, linkedRecipes } = data
  const content = editorContentOf(recipe)
  const isOwner = suggestedVisibility !== null
  const timeLabel = timeText(recipe.totalTime)
  const stepCountLabel = `${stepsCount} ${stepsCount === 1 ? "Step" : "Steps"}`
  const cookMeta = timeLabel === "" ? stepCountLabel : `${stepCountLabel} · ${timeLabel}`
  const canReportRecipe =
    !isOwner &&
    recipe.state === "published" &&
    recipe.visibility === "public" &&
    recipe.moderatorHiddenAt === null
  const updated = updatedText(recipe)

  return (
    <article className="flex flex-col gap-6 md:grid md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] md:items-start md:gap-8">
      {isOwner && recipe.moderatorHiddenAt !== null ? (
        <section
          aria-label="Moderation notice"
          className="flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-warning md:col-span-2"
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
      <div className="flex flex-col gap-5 md:sticky md:top-8">
        <CoverPhoto
          recipeId={recipe.id}
          photoId={content.coverPhotoId}
          copy="large"
          alt="Cover photo"
          className="aspect-[4/3] w-full rounded-2xl"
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
          {recipe.yield === null ? null : (
            <YieldStepper
              baseYield={recipe.yield}
              scaledCount={cookState.scaledYield}
              onChange={(next) => setScaledYield(recipe.id, next)}
            />
          )}
          {timeLabel === "" ? null : (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <ClockIcon className="size-4" aria-hidden="true" />
              {timeLabel}
            </p>
          )}
          {soonestTimer === undefined ? null : (
            <button
              type="button"
              data-testid="overview-timer-pill"
              onClick={() => setTimerSheetOpen(true)}
              className="flex items-center gap-2 self-start rounded-full bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground shadow-xs transition-opacity hover:opacity-95 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 rounded-full bg-primary-foreground",
                  soonestTimer.status === "running" && "animate-pulse",
                )}
              />
              <span>Step {soonestTimer.stepNumber} ·</span>
              <span className="tabular-nums">
                {formatCountdown(remainingMsOf(soonestTimer, nowMs))}
              </span>
              {runningOrPaused.length > 1 ? (
                <span className="rounded-full bg-primary-foreground/20 px-1.5 py-0.5 text-xs leading-none tabular-nums">
                  +{runningOrPaused.length - 1}
                </span>
              ) : null}
              <ChevronDownIcon className="size-3.5 opacity-85" aria-hidden="true" />
            </button>
          )}
          <FacetList
            mealTypes={content.mealTypes}
            cuisines={content.cuisines}
            foodCategories={content.foodCategories}
          />
          <TagList tags={content.tags} />

          {/* Tablet & desktop compact Start button */}
          {canCook ? (
            <div className="hidden flex-col gap-2 pt-1 md:flex">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="lg"
                  onClick={(e) => startCookMode(e, false)}
                  className="gap-2"
                >
                  <PlayIcon className="size-4 fill-current" aria-hidden="true" />
                  {resumeStep > 0 ? `Carry on from Step ${resumeStep}` : "Start cooking"}
                </Button>
                {resumeStep > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={(e) => startCookMode(e, true)}
                    className="gap-1.5"
                  >
                    <RotateCcwIcon className="size-4" aria-hidden="true" />
                    Start over
                  </Button>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">{cookMeta}</p>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {isOwner ? (
              online ? (
                <Link
                  to="/recipes/$recipeId/edit"
                  params={{ recipeId: recipe.id }}
                  search={{ screen: recipe.state === "draft" ? "review" : "name" }}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "h-10 gap-2 px-4",
                  )}
                >
                  <PenLineIcon className="size-4" />
                  {recipe.state === "draft" ? "Carry on writing" : "Edit"}
                </Link>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  aria-disabled="true"
                  className="h-10 gap-2 px-4 opacity-50"
                  onClick={() => showToast(OFFLINE_WRITE_MESSAGE)}
                >
                  <PenLineIcon className="size-4" />
                  {recipe.state === "draft" ? "Carry on writing" : "Edit"}
                </Button>
              )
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
                aria-disabled={!online || undefined}
                className={cn("h-10 gap-2 px-3 text-muted-foreground", !online && "opacity-50")}
                onClick={() => {
                  if (!online) {
                    showToast(OFFLINE_WRITE_MESSAGE)
                    return
                  }
                  setReportTarget({
                    kind: "recipe",
                    id: recipe.id,
                    label: recipe.title.trim() === "" ? "this recipe" : recipe.title,
                  })
                }}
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
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        <RecipeBody
          recipe={recipe}
          links={linkedRecipes}
          onHowToMake={howToMake.open}
          scale={scale}
          scaledLine={scaledLine}
          ticked={tickedSet}
          onToggleTick={(id) => toggleIngredientTick(recipe.id, id)}
        />
        {howToMake.sheet}
        <TimerSheet
          open={timerSheetOpen}
          onOpenChange={setTimerSheetOpen}
          timers={activeTimers}
          nowMs={nowMs}
        />
        <TimerDoneOverlay timer={doneTimer} nowMs={nowMs} />

        {recipe.state === "published" ? <Comments recipeId={recipe.id} /> : null}
      </div>

      {/* Phone sticky "Ready to cook?" / "Carry on from Step N" card */}
      {canCook ? (
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-20 flex flex-col gap-2 md:hidden">
          <button
            type="button"
            onClick={(e) => startCookMode(e, false)}
            className="flex w-full items-center justify-between gap-3 rounded-2xl bg-primary px-4 py-3.5 text-left text-primary-foreground shadow-lg transition-transform active:scale-[0.99] focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold">
                {resumeStep > 0 ? `Carry on from Step ${resumeStep}` : "Ready to cook?"}
              </span>
              <span className="text-xs text-primary-foreground/85">{cookMeta}</span>
            </span>
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-foreground/20"
            >
              <PlayIcon className="size-4 fill-current" />
            </span>
          </button>
          {resumeStep > 0 ? (
            <button
              type="button"
              onClick={(e) => startCookMode(e, true)}
              className="flex items-center justify-center gap-1.5 self-center rounded-full border border-border bg-card px-4 py-1.5 text-xs font-medium text-foreground shadow-xs"
            >
              <RotateCcwIcon className="size-3.5" aria-hidden="true" />
              Start over
            </button>
          ) : null}
        </div>
      ) : null}

      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
    </article>
  )
}

export const Route = createFileRoute("/_app/recipes_/$recipeId")({
  head: () => ({ meta: [{ title: "Recipe - Recipe Dock" }] }),
  component: RecipeOverview,
})
