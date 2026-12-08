import { chooseTechnique } from "@recipe-dock/domain"
import { Button } from "@recipe-dock/ui/components/button"
import { Drawing } from "@recipe-dock/ui/components/drawing"
import {
  CheckIcon,
  ChevronRightIcon,
  LightbulbIcon,
  Link2Icon,
  MoonIcon,
  ShoppingBasketIcon,
  SunIcon,
  TriangleAlertIcon,
  XIcon,
} from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useNavigate } from "@tanstack/react-router"
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { editorContentOf, type LinkedRecipe, type Recipe } from "../../lib/api.ts"
import {
  consumeCookRevealOrigin,
  markCookTutorialSeen,
  setCookStep,
  setCookTheme,
  toggleIngredientTick,
  useCookRecipeState,
  useCookTheme,
  useCookTutorialSeen,
} from "../../lib/cook-state.ts"
import { ingredientText, timeText } from "../../lib/recipe-text.ts"
import { useLinkedRecipeSheet } from "../linked-recipe-sheet.tsx"
import { TipNotes } from "../recipe-view.tsx"
import { BasketSheet, type BasketTab } from "./basket-sheet.tsx"
import { CookTutorial, type TutorialStep } from "./cook-tutorial.tsx"
import { ReadyRing } from "./ready-ring.tsx"
import { useWakeLock } from "./use-wake-lock.ts"

type RevealStyle = CSSProperties & {
  "--cook-rx": string
  "--cook-ry": string
}

const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable
}

/**
 * Cook Mode: dark by default (with a light option), one Step at a time in
 * large serif text, next Step peeking ("Then"), lower 60% / upper 40% tap
 * zones, swipe, keyboard navigation, silent Screen Wake Lock, Ingredient
 * basket, technique drawing behind each Step, tablet pills and desktop rail.
 */
export const CookMode = ({
  recipe,
  linkedRecipes,
}: {
  readonly recipe: Recipe
  readonly linkedRecipes: ReadonlyArray<LinkedRecipe>
}) => {
  const navigate = useNavigate()
  const content = useMemo(() => editorContentOf(recipe), [recipe])
  const steps = content.steps
  const totalSteps = steps.length

  const cookState = useCookRecipeState(recipe.id)
  const cookTheme = useCookTheme()
  const tutorialSeen = useCookTutorialSeen()
  const howToMake = useLinkedRecipeSheet(recipe.title)

  const [stepIndex, setStepIndex] = useState<number>(() => Math.min(cookState.step, totalSteps))
  const [basketOpen, setBasketOpen] = useState(false)
  const [basketTab, setBasketTab] = useState<BasketTab>("step")
  const [adviceOpen, setAdviceOpen] = useState(false)
  const [tutorialStep, setTutorialStep] = useState<TutorialStep | null>(() =>
    !tutorialSeen && totalSteps > 0 ? 1 : null,
  )
  const [revealOrigin] = useState(() => consumeCookRevealOrigin())

  const touchStartY = useRef<number | null>(null)
  const suppressNextClick = useRef(false)

  useWakeLock(true)

  const tickedSet = useMemo(() => new Set(cookState.ticked), [cookState.ticked])
  const readyCount = useMemo(
    () => content.ingredients.filter(({ id }) => tickedSet.has(id)).length,
    [content.ingredients, tickedSet],
  )

  const isIntro = stepIndex === 0
  const isFinish = stepIndex > totalSteps
  const currentStep = !isIntro && !isFinish ? steps[stepIndex - 1] : undefined
  const nextStep = !isIntro && !isFinish && stepIndex < totalSteps ? steps[stepIndex] : undefined

  const stepIngredients = useMemo(() => {
    if (currentStep === undefined) return []
    const byId = new Map(content.ingredients.map((ing) => [ing.id, ing]))
    return currentStep.ingredients.flatMap(({ ingredientId, amount }) => {
      const ing = byId.get(ingredientId)
      if (ing === undefined) return []
      return [amount === null ? ing : { ...ing, quantity: amount }]
    })
  }, [content.ingredients, currentStep])

  const stepWarnings = useMemo(
    () =>
      currentStep === undefined
        ? []
        : currentStep.tips.filter((t) => t.kind === "warning" && t.text.trim() !== ""),
    [currentStep],
  )

  const stepAdvice = useMemo(
    () =>
      currentStep === undefined
        ? []
        : currentStep.tips.filter((t) => t.kind === "advice" && t.text.trim() !== ""),
    [currentStep],
  )

  const recipeTips = useMemo(
    () =>
      content.tips
        .filter(({ text }) => text.trim() !== "")
        .toSorted((a, b) => (a.kind === b.kind ? 0 : a.kind === "warning" ? -1 : 1)),
    [content.tips],
  )

  const technique = useMemo(() => {
    if (currentStep !== undefined) return chooseTechnique(currentStep.text)
    if (steps[0] !== undefined) return chooseTechnique(steps[0].text)
    return "pot"
  }, [currentStep, steps])

  const moveTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(totalSteps + 1, next))
      setStepIndex(clamped)
      setAdviceOpen(false)
      setCookStep(recipe.id, Math.min(clamped, totalSteps))
    },
    [recipe.id, totalSteps],
  )

  const goNext = useCallback(() => {
    if (stepIndex <= totalSteps) moveTo(stepIndex + 1)
  }, [moveTo, stepIndex, totalSteps])

  const goPrev = useCallback(() => {
    if (stepIndex > 0) moveTo(stepIndex - 1)
  }, [moveTo, stepIndex])

  const exitCookMode = useCallback(
    (resetProgress = false) => {
      if (resetProgress) setCookStep(recipe.id, 0)
      void navigate({ to: "/recipes/$recipeId", params: { recipeId: recipe.id } })
    },
    [navigate, recipe.id],
  )

  const openBasket = useCallback(
    (tab?: BasketTab) => {
      const targetTab = tab ?? (isIntro ? "all" : "step")
      setBasketTab(targetTab)
      setBasketOpen(true)
      if (tutorialStep === 3) {
        setTutorialStep(null)
        markCookTutorialSeen()
      }
    },
    [isIntro, tutorialStep],
  )

  const dismissTutorial = useCallback(() => {
    setTutorialStep(null)
    markCookTutorialSeen()
  }, [])

  // Keyboard navigation on every device: Arrows, PageUp/PageDown, Space, Escape.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (event.key === "Escape") {
        event.preventDefault()
        if (tutorialStep !== null) {
          dismissTutorial()
          return
        }
        if (adviceOpen) {
          setAdviceOpen(false)
          return
        }
        if (basketOpen) {
          setBasketOpen(false)
          return
        }
        exitCookMode(false)
        return
      }

      if (basketOpen || tutorialStep !== null) return

      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowRight" ||
        event.key === "PageDown" ||
        (event.key === " " && !event.shiftKey)
      ) {
        event.preventDefault()
        goNext()
        return
      }

      if (
        event.key === "ArrowUp" ||
        event.key === "ArrowLeft" ||
        event.key === "PageUp" ||
        (event.key === " " && event.shiftKey)
      ) {
        event.preventDefault()
        goPrev()
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [adviceOpen, basketOpen, dismissTutorial, exitCookMode, goNext, goPrev, tutorialStep])

  const progressRatio = totalSteps <= 0 ? 1 : Math.min(1, stepIndex / totalSteps)
  const timeLabel = timeText(recipe.totalTime)
  const stepCountLabel = `${totalSteps} ${totalSteps === 1 ? "Step" : "Steps"}`
  const revealStyle: RevealStyle | undefined =
    revealOrigin === null
      ? undefined
      : {
          "--cook-rx": `${revealOrigin.x}px`,
          "--cook-ry": `${revealOrigin.y}px`,
        }

  return (
    <div
      data-color-scheme={cookTheme}
      data-testid="cook-mode"
      style={revealStyle}
      className="rd-cook-reveal fixed inset-0 flex flex-col overflow-hidden bg-background text-foreground select-none"
    >
      {/* Top bar: close, thin progress line, "N / total", light/dark toggle, basket */}
      <header className="relative z-30 flex h-14 shrink-0 items-center gap-3 border-b border-border/60 px-3 sm:px-5">
        <button
          type="button"
          aria-label="Leave Cook Mode"
          onClick={() => exitCookMode(false)}
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <XIcon className="size-5" aria-hidden="true" />
        </button>

        <div className="relative h-1 flex-1 overflow-hidden rounded-full bg-border">
          <progress
            aria-label="Cooking progress"
            value={Math.min(stepIndex, totalSteps)}
            max={Math.max(1, totalSteps)}
            className="sr-only"
          />
          <div
            aria-hidden="true"
            className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>

        <span
          data-testid="cook-progress-label"
          className="min-w-12 text-right text-sm font-medium text-muted-foreground tabular-nums"
        >
          {isIntro ? "Start" : isFinish ? "Done" : `${stepIndex} / ${totalSteps}`}
        </span>

        <button
          type="button"
          aria-label={
            cookTheme === "dark" ? "Switch to light Cook Mode" : "Switch to dark Cook Mode"
          }
          onClick={() => setCookTheme(cookTheme === "dark" ? "light" : "dark")}
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {cookTheme === "dark" ? (
            <SunIcon className="size-5" aria-hidden="true" />
          ) : (
            <MoonIcon className="size-5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          aria-label={
            !isIntro && !isFinish && stepIngredients.length > 0
              ? `Ingredients (${stepIngredients.length} in this Step)`
              : "Ingredients"
          }
          onClick={() => openBasket()}
          className={cn(
            "relative flex size-10 shrink-0 items-center justify-center rounded-full text-foreground/90 transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
            tutorialStep === 3 && "z-50 ring-3 ring-primary",
          )}
        >
          <ShoppingBasketIcon className="size-5" aria-hidden="true" />
          {!isIntro && !isFinish && stepIngredients.length > 0 ? (
            <span
              data-testid="basket-badge"
              className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] leading-5 font-bold text-primary-foreground tabular-nums"
            >
              {stepIngredients.length}
            </span>
          ) : null}
        </button>
      </header>

      {/* Main area: centred Step stage + narrow desktop "In this Step" rail */}
      <div
        className={cn(
          "relative flex min-h-0 flex-1",
          !isIntro && !isFinish && "lg:grid lg:grid-cols-[minmax(0,1fr)_20rem]",
        )}
      >
        <main
          className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
          onTouchStart={(event) => {
            if (isFinish || tutorialStep !== null || basketOpen) return
            touchStartY.current = event.touches[0]?.clientY ?? null
          }}
          onTouchEnd={(event) => {
            if (touchStartY.current === null || isFinish || tutorialStep !== null || basketOpen) {
              touchStartY.current = null
              return
            }
            const endY = event.changedTouches[0]?.clientY ?? touchStartY.current
            const dy = endY - touchStartY.current
            touchStartY.current = null
            if (Math.abs(dy) >= 44) {
              suppressNextClick.current = true
              if (dy < 0) goNext()
              else goPrev()
            }
          }}
        >
          {/* Faint animated technique drawing behind each Step */}
          {!isIntro && !isFinish ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
            >
              <Drawing
                technique={technique}
                data-technique={technique}
                className="h-64 w-auto max-w-[80%] text-draw opacity-[0.14] sm:h-80"
              />
            </div>
          ) : null}

          {/* Tap zones: upper 40% for back, lower 60% for next */}
          {!isFinish ? (
            <div className="absolute inset-0 z-10 flex flex-col">
              <button
                type="button"
                aria-label="Previous step"
                data-testid="tap-zone-prev"
                disabled={isIntro}
                onClick={() => {
                  if (suppressNextClick.current) {
                    suppressNextClick.current = false
                    return
                  }
                  goPrev()
                }}
                className="h-[40%] w-full cursor-pointer bg-transparent focus:outline-none disabled:cursor-default"
              />
              <button
                type="button"
                aria-label="Next step"
                data-testid="tap-zone-next"
                onClick={() => {
                  if (suppressNextClick.current) {
                    suppressNextClick.current = false
                    return
                  }
                  goNext()
                }}
                className="h-[60%] w-full cursor-pointer bg-transparent focus:outline-none"
              />
            </div>
          ) : null}

          {/* Intro card */}
          {isIntro ? (
            <div className="pointer-events-none relative z-20 mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-5 overflow-y-auto px-6 py-8 text-center">
              <Drawing technique={technique} className="h-24 w-auto text-draw" />
              <div className="flex flex-col gap-1.5">
                <p className="text-sm font-semibold tracking-wide text-primary uppercase">
                  Let&apos;s cook
                </p>
                <h1 className="font-serif text-3xl sm:text-4xl">
                  {recipe.title.trim() === "" ? "Untitled recipe" : recipe.title}
                </h1>
                <p className="text-sm text-muted-foreground">
                  {stepCountLabel}
                  {timeLabel === "" ? "" : ` · ${timeLabel}`}
                </p>
              </div>

              {content.ingredients.length > 0 ? (
                <button
                  type="button"
                  onClick={() => openBasket("all")}
                  className="pointer-events-auto flex items-center gap-3 rounded-full border border-border bg-card px-4 py-2.5 text-sm font-medium text-card-foreground shadow-xs transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <ReadyRing ready={readyCount} total={content.ingredients.length} />
                  <span>
                    {readyCount} of {content.ingredients.length} Ingredients ready
                  </span>
                  <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                </button>
              ) : null}

              {recipeTips.length > 0 ? (
                <section
                  aria-labelledby="before-you-start"
                  className="pointer-events-auto mt-1 flex w-full max-w-md flex-col gap-2 text-left"
                >
                  <h2
                    id="before-you-start"
                    className="text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                  >
                    Before you start
                  </h2>
                  <TipNotes tips={recipeTips} label="Before you start" />
                </section>
              ) : null}

              <p className="mt-auto pt-4 text-xs text-muted-foreground">
                Tap below or press Space to begin
              </p>
            </div>
          ) : null}

          {/* Active Step */}
          {currentStep !== undefined ? (
            <div className="pointer-events-none relative z-20 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-between px-6 py-6 sm:px-10 sm:py-10">
              <div className="my-auto flex flex-col gap-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold tracking-wide text-primary uppercase">
                    Step {stepIndex}
                  </p>
                  {stepAdvice.length > 0 ? (
                    <div className="pointer-events-auto relative">
                      <button
                        type="button"
                        aria-label={
                          stepAdvice.length === 1
                            ? "Show tip for this Step"
                            : "Show tips for this Step"
                        }
                        aria-expanded={adviceOpen}
                        onClick={() => setAdviceOpen((open) => !open)}
                        className={cn(
                          "flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                          adviceOpen
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card/90 text-card-foreground hover:bg-muted",
                        )}
                      >
                        <LightbulbIcon className="size-3.5" aria-hidden="true" />
                        <span>Tip</span>
                      </button>
                    </div>
                  ) : null}
                </div>

                <p
                  data-testid="cook-step-text"
                  className="font-serif text-2xl leading-snug sm:text-3xl md:text-4xl md:leading-snug"
                >
                  {currentStep.text}
                </p>

                {/* Step Warnings inline in amber */}
                {stepWarnings.length > 0 ? (
                  <ul aria-label="Step warnings" className="flex flex-col gap-2">
                    {stepWarnings.map((warning) => (
                      <li
                        key={warning.id}
                        className="flex items-start gap-2.5 rounded-xl bg-warning-soft px-4 py-3 text-sm font-medium text-warning"
                      >
                        <TriangleAlertIcon
                          className="mt-0.5 size-4 shrink-0"
                          aria-label="Warning"
                        />
                        <span>{warning.text}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {/* Step Advice panel (revealed by the bulb button) */}
                {adviceOpen && stepAdvice.length > 0 ? (
                  <section
                    aria-label="Step advice"
                    className="pointer-events-auto flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 text-sm text-card-foreground shadow-lg"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        <LightbulbIcon className="size-3.5" aria-hidden="true" />
                        Tip
                      </span>
                      <button
                        type="button"
                        aria-label="Close tip"
                        onClick={() => setAdviceOpen(false)}
                        className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <XIcon className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                    <ul className="flex flex-col gap-1.5">
                      {stepAdvice.map((tip) => (
                        <li key={tip.id}>{tip.text}</li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {/* Tablet: this Step's Ingredients as tickable pills beneath the Step */}
                {stepIngredients.length > 0 ? (
                  <div
                    aria-label="In this Step"
                    className="pointer-events-auto hidden flex-wrap gap-2 pt-2 md:flex lg:hidden"
                  >
                    {stepIngredients.map((ingredient) => {
                      const checked = tickedSet.has(ingredient.id)
                      return (
                        <label
                          key={ingredient.id}
                          className={cn(
                            "relative flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                            checked
                              ? "border-primary/40 bg-primary/15 text-muted-foreground line-through"
                              : "border-border bg-card/85 text-card-foreground hover:bg-muted",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleIngredientTick(recipe.id, ingredient.id)}
                            className="absolute inset-0 cursor-pointer opacity-0"
                          />
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-4 shrink-0 items-center justify-center rounded-full border",
                              checked
                                ? "rd-tick-checked border-primary bg-primary text-primary-foreground"
                                : "border-line-strong",
                            )}
                          >
                            {checked ? <CheckIcon className="size-2.5 stroke-[3]" /> : null}
                          </span>
                          <span>{ingredientText(ingredient)}</span>
                        </label>
                      )
                    })}
                  </div>
                ) : null}
              </div>

              {/* Next Step peek ("Then") — never includes Tips or Warnings */}
              {nextStep !== undefined ? (
                <div
                  data-testid="cook-next-peek"
                  className="mt-6 border-t border-border/50 pt-4 text-left"
                >
                  <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Then
                  </p>
                  <p className="mt-1 line-clamp-2 font-serif text-base text-muted-foreground">
                    {nextStep.text}
                  </p>
                </div>
              ) : (
                <div className="mt-6 border-t border-border/50 pt-4 text-left">
                  <p className="text-xs font-medium text-muted-foreground">
                    Last Step · tap below to finish
                  </p>
                </div>
              )}
            </div>
          ) : null}

          {/* Finish screen */}
          {isFinish ? (
            <div className="relative z-20 mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-5 px-6 py-10 text-center">
              <Drawing technique="plate" className="h-28 w-auto text-draw" />
              <div className="flex flex-col gap-2">
                <h1 className="font-serif text-4xl">Bon appétit!</h1>
                <p className="text-base text-muted-foreground">
                  That&apos;s it. Hope it tastes the way you remember.
                </p>
                <p className="text-sm font-medium text-foreground/80">
                  {recipe.title.trim() === "" ? "Untitled recipe" : recipe.title}
                </p>
              </div>
              <div className="mt-2 flex w-full flex-col gap-2.5">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => exitCookMode(true)}
                  className="w-full"
                >
                  Back to the Recipe
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="lg"
                  onClick={() => moveTo(totalSteps)}
                  className="w-full"
                >
                  Back to the last Step
                </Button>
              </div>
            </div>
          ) : null}
        </main>

        {/* Desktop: narrow "In this Step" Ingredient rail */}
        {!isIntro && !isFinish ? (
          <aside
            aria-label="In this Step"
            className="hidden border-l border-border/60 bg-card/50 p-5 lg:flex lg:flex-col lg:gap-4 lg:overflow-y-auto"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                In this Step
              </h2>
              <button
                type="button"
                onClick={() => openBasket("all")}
                className="text-xs font-medium text-brand-text underline-offset-4 hover:underline"
              >
                All ({content.ingredients.length})
              </button>
            </div>
            {stepIngredients.length === 0 ? (
              <p className="text-sm text-muted-foreground">No Ingredients tagged for this Step.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border/60">
                {stepIngredients.map((ingredient) => {
                  const checked = tickedSet.has(ingredient.id)
                  const link = linkedRecipes.find(({ id }) => id === ingredient.linkedRecipeId)
                  return (
                    <li key={ingredient.id} className="flex flex-col gap-1.5 py-2.5 first:pt-0">
                      <label className="relative flex cursor-pointer items-start gap-2.5 rounded-lg text-left text-sm has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleIngredientTick(recipe.id, ingredient.id)}
                          className="absolute inset-0 cursor-pointer opacity-0"
                        />
                        <span
                          aria-hidden="true"
                          className={cn(
                            "mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                            checked
                              ? "rd-tick-checked border-primary bg-primary text-primary-foreground"
                              : "border-line-strong",
                          )}
                        >
                          {checked ? <CheckIcon className="size-2.5 stroke-[3]" /> : null}
                        </span>
                        <span className={cn(checked && "text-muted-foreground line-through")}>
                          {ingredientText(ingredient)}
                        </span>
                      </label>
                      {link === undefined ? null : (
                        <button
                          type="button"
                          aria-label={`How to make ${ingredient.name}`}
                          onClick={() => howToMake.open(link)}
                          className="ml-7 flex items-center gap-1 self-start text-xs font-semibold text-brand-text underline-offset-4 hover:underline"
                        >
                          <Link2Icon className="size-3" aria-hidden="true" />
                          How to make
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </aside>
        ) : null}
      </div>

      {/* First-time hands-on tutorial */}
      {tutorialStep !== null ? (
        <CookTutorial
          step={tutorialStep}
          onTryNext={() => {
            goNext()
            setTutorialStep(2)
          }}
          onTryBack={() => {
            goPrev()
            setTutorialStep(3)
          }}
          onFinish={dismissTutorial}
          onSkip={dismissTutorial}
        />
      ) : null}

      {/* Ingredient basket sheet */}
      <BasketSheet
        open={basketOpen}
        onOpenChange={setBasketOpen}
        tab={basketTab}
        onTabChange={setBasketTab}
        stepNumber={isIntro || isFinish ? 0 : stepIndex}
        stepIngredients={stepIngredients}
        allIngredients={content.ingredients}
        links={linkedRecipes}
        ticked={tickedSet}
        onToggleTick={(id) => toggleIngredientTick(recipe.id, id)}
        onHowToMake={howToMake.open}
        theme={cookTheme}
      />

      {howToMake.sheet}
    </div>
  )
}
