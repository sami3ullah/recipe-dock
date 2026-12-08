import { readIngredientLine } from "@recipe-dock/domain/ingredient-line"
import { yieldLimits } from "@recipe-dock/domain/recipe-limits"
import { totalTimePresets } from "@recipe-dock/domain/recipe-total-time"
import { Button } from "@recipe-dock/ui/components/button"
import { Input } from "@recipe-dock/ui/components/input"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useState } from "react"

import type { EditorContent, MarkedSpot, Original } from "../../lib/api.ts"
import { ingredientText, timeText, yieldText } from "../../lib/recipe-text.ts"
import { OptionChip } from "./parts.tsx"

/**
 * The one consistent visual style for every uncertain or guessed value from an
 * Import: a small amber dot and "Not sure we read this right".
 */
export const MarkedSpotBadge = ({ className }: { readonly className?: string }) => (
  <span
    data-testid="marked-spot-badge"
    className={cn(
      "inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300",
      className,
    )}
  >
    <span className="size-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
    Not sure we read this right
  </span>
)

const spotFieldLabel = (spot: MarkedSpot): string => {
  switch (spot.field) {
    case "title":
      return "Recipe name"
    case "yield":
      return "Servings"
    case "totalTime":
      return "Total time"
    case "ingredient":
      return "Ingredient"
    case "step":
      return "Step"
    case "tip":
      return "Tip"
    default:
      return "Value"
  }
}

const spotDisplayValue = (spot: MarkedSpot, content: EditorContent): string => {
  switch (spot.field) {
    case "title":
      return content.title.trim() === "" ? "Untitled recipe" : content.title
    case "yield":
      return content.yield === null ? "Not set" : yieldText(content.yield)
    case "totalTime":
      return content.totalTime === null ? "Not set" : timeText(content.totalTime)
    case "ingredient": {
      const ing = content.ingredients.find((i) => i.id === spot.partId)
      if (ing === undefined) return "Removed ingredient"
      const base = ingredientText(ing)
      return ing.note.trim() === "" ? base : `${base}, ${ing.note}`
    }
    case "step": {
      const step = content.steps.find((s) => s.id === spot.partId)
      return step?.text ?? "Removed step"
    }
    case "tip": {
      const recipeTip = content.tips.find((t) => t.id === spot.partId)
      if (recipeTip !== undefined) return recipeTip.text
      for (const s of content.steps) {
        const stepTip = s.tips.find((t) => t.id === spot.partId)
        if (stepTip !== undefined) return stepTip.text
      }
      return "Removed tip"
    }
    default:
      return ""
  }
}

const spotCountLabel = (n: number) => (n === 1 ? "1 spot" : `${n} spots`)

interface SpotDraftEdit {
  readonly text: string
  readonly yieldCount: number
  readonly yieldNoun: string
  readonly totalTime: EditorContent["totalTime"]
}

const initialDraftFor = (spot: MarkedSpot, content: EditorContent): SpotDraftEdit => ({
  text:
    spot.field === "title"
      ? content.title
      : spot.field === "ingredient"
        ? spotDisplayValue(spot, content)
        : spot.field === "step" || spot.field === "tip"
          ? spotDisplayValue(spot, content)
          : "",
  yieldCount: content.yield?.count ?? 4,
  yieldNoun: content.yield?.noun ?? "servings",
  totalTime: content.totalTime,
})

const buildContentPatch = (
  spot: MarkedSpot,
  content: EditorContent,
  draft: SpotDraftEdit,
): Partial<EditorContent> => {
  switch (spot.field) {
    case "title":
      return { title: draft.text }
    case "yield": {
      const count = Math.min(
        yieldLimits.max,
        Math.max(yieldLimits.min, Math.round(draft.yieldCount) || 1),
      )
      const noun = draft.yieldNoun.trim() || "servings"
      return { yield: { count, noun } }
    }
    case "totalTime":
      return { totalTime: draft.totalTime }
    case "ingredient": {
      const parsed = readIngredientLine(draft.text)
      return {
        ingredients: content.ingredients.map((ing) =>
          ing.id === spot.partId
            ? parsed === null
              ? { ...ing, name: draft.text.trim() || ing.name }
              : {
                  ...ing,
                  quantity: parsed.quantity,
                  unit: parsed.unit,
                  name: parsed.name || draft.text.trim() || ing.name,
                  note: parsed.note,
                }
            : ing,
        ),
      }
    }
    case "step":
      return {
        steps: content.steps.map((s) => (s.id === spot.partId ? { ...s, text: draft.text } : s)),
      }
    case "tip": {
      if (content.tips.some((t) => t.id === spot.partId)) {
        return {
          tips: content.tips.map((t) => (t.id === spot.partId ? { ...t, text: draft.text } : t)),
        }
      }
      return {
        steps: content.steps.map((s) => ({
          ...s,
          tips: s.tips.map((t) => (t.id === spot.partId ? { ...t, text: draft.text } : t)),
        })),
      }
    }
    default:
      return {}
  }
}

/**
 * The "Check first" guided walk for an imported Draft:
 * - Intro with spot count + "Skip, I'll look it over myself"
 * - One spot per screen: "Your original" (cut-out line or "It doesn't say, so we made a guess")
 *   + tappable "We read it as" / "Our guess" value
 *   + "Looks right" (or "Next" after a change) + quiet "Skip"
 * - Ending: "All checked" or "N spots left for later"
 */
export const CheckFirstWalk = ({
  spots,
  content,
  original,
  startAtSpot = false,
  busy = false,
  onLooksRight,
  onSaveSpotChange,
  onSeeOriginal,
  onDone,
}: {
  readonly spots: ReadonlyArray<MarkedSpot>
  readonly content: EditorContent
  readonly original: Original | null
  /** True when launched from Review's "Check next" button (skips the intro). */
  readonly startAtSpot?: boolean
  readonly busy?: boolean
  readonly onLooksRight: (spotId: string) => Promise<void>
  readonly onSaveSpotChange: (spotId: string, changes: Partial<EditorContent>) => Promise<void>
  readonly onSeeOriginal: () => void
  readonly onDone: () => void
}) => {
  // Freeze the ordered queue of spots for this walk so resolving/skipping advances cleanly.
  const [walkQueue] = useState<ReadonlyArray<MarkedSpot>>(() => [...spots])
  const [phase, setPhase] = useState<"intro" | "spot" | "done">(() =>
    walkQueue.length === 0 ? "done" : startAtSpot ? "spot" : "intro",
  )
  const [index, setIndex] = useState(0)
  const [skippedCount, setSkippedCount] = useState(0)
  const [editing, setEditing] = useState(false)
  const [changed, setChanged] = useState(false)
  const [draft, setDraft] = useState<SpotDraftEdit>(() =>
    walkQueue[0] === undefined
      ? { text: "", yieldCount: 4, yieldNoun: "servings", totalTime: null }
      : initialDraftFor(walkQueue[0], content),
  )

  const currentSpot = walkQueue[index]

  const advanceTo = (nextIdx: number) => {
    const nextSpot = walkQueue[nextIdx]
    if (nextSpot === undefined) {
      setPhase("done")
      return
    }
    setIndex(nextIdx)
    setEditing(false)
    setChanged(false)
    setDraft(initialDraftFor(nextSpot, content))
  }

  const handlePrimary = async () => {
    if (currentSpot === undefined || busy) return
    if (changed) {
      const patch = buildContentPatch(currentSpot, content, draft)
      await onSaveSpotChange(currentSpot.id, patch)
    } else {
      await onLooksRight(currentSpot.id)
    }
    advanceTo(index + 1)
  }

  const handleSkipOne = () => {
    if (busy) return
    setSkippedCount((n) => n + 1)
    advanceTo(index + 1)
  }

  if (phase === "intro") {
    return (
      <section
        data-testid="check-first-intro"
        className="mx-auto flex w-full max-w-[540px] flex-1 flex-col justify-center gap-6 py-8"
      >
        <div className="flex flex-col gap-3">
          <MarkedSpotBadge />
          <h1 className="font-serif text-3xl leading-tight">Check first</h1>
          <p className="text-base text-muted-foreground">
            We weren't sure about{" "}
            <strong className="font-semibold text-foreground">
              {spotCountLabel(walkQueue.length)}
            </strong>{" "}
            in this import. Take a quick look against your original before you edit or publish.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <Button
            type="button"
            className="h-14 rounded-full text-base"
            onClick={() => {
              const first = walkQueue[0]
              if (first !== undefined) setDraft(initialDraftFor(first, content))
              setPhase("spot")
            }}
          >
            Start checking
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-12 rounded-full text-sm text-muted-foreground"
            onClick={onDone}
          >
            Skip, I'll look it over myself
          </Button>
        </div>
      </section>
    )
  }

  if (phase === "done" || currentSpot === undefined) {
    const remaining = skippedCount
    return (
      <section
        data-testid="check-first-done"
        className="mx-auto flex w-full max-w-[540px] flex-1 flex-col justify-center gap-6 py-8"
      >
        <div className="flex flex-col gap-2">
          <h1 className="font-serif text-3xl leading-tight">
            {remaining === 0
              ? "All checked"
              : remaining === 1
                ? "1 spot left for later"
                : `${remaining} spots left for later`}
          </h1>
          <p className="text-base text-muted-foreground">
            {remaining === 0
              ? "Every marked spot has been checked. Look over the recipe when you're ready to publish."
              : "You can come back to the remaining spots anytime from the review screen."}
          </p>
        </div>
        <Button type="button" className="h-14 rounded-full text-base" onClick={onDone}>
          Look it over
        </Button>
      </section>
    )
  }

  const isGuess = currentSpot.reason === "guessed" || currentSpot.originalExcerpt === null
  const valueLabel = currentSpot.reason === "guessed" ? "Our guess" : "We read it as"
  const displayValue = changed
    ? currentSpot.field === "totalTime"
      ? draft.totalTime === null
        ? "Not set"
        : timeText(draft.totalTime)
      : currentSpot.field === "yield"
        ? yieldText({ count: draft.yieldCount || 1, noun: draft.yieldNoun || "servings" })
        : draft.text
    : spotDisplayValue(currentSpot, content)

  return (
    <section
      data-testid="check-first-spot"
      data-spot-id={currentSpot.id}
      className="mx-auto flex w-full max-w-[540px] flex-1 flex-col gap-5 py-4"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Spot {index + 1} of {walkQueue.length} · {spotFieldLabel(currentSpot)}
        </p>
        <button
          type="button"
          onClick={onDone}
          className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Skip, I'll look it over myself
        </button>
      </div>

      <MarkedSpotBadge />

      <div className="flex flex-col gap-2 rounded-2xl border bg-muted/40 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Your original
          </p>
          {currentSpot.originalPage !== null ? (
            <span className="text-xs text-muted-foreground">Page {currentSpot.originalPage}</span>
          ) : null}
        </div>
        {isGuess ? (
          <p className="text-base text-muted-foreground italic">
            It doesn't say, so we made a guess
          </p>
        ) : (
          <p data-testid="spot-original-excerpt" className="font-serif text-lg text-foreground">
            {currentSpot.originalExcerpt}
          </p>
        )}
        {original !== null ? (
          <button
            type="button"
            onClick={onSeeOriginal}
            className="self-start text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Your original
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {valueLabel}
        </p>
        {editing ? (
          <div className="flex flex-col gap-3">
            {currentSpot.field === "totalTime" ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {totalTimePresets.map(({ minutes, label }) => (
                  <OptionChip
                    key={minutes}
                    name="spot-total-time"
                    value={String(minutes)}
                    checked={draft.totalTime === minutes}
                    onChange={() => {
                      setDraft((d) => ({ ...d, totalTime: minutes }))
                      setChanged(true)
                    }}
                  >
                    {label}
                  </OptionChip>
                ))}
              </div>
            ) : currentSpot.field === "yield" ? (
              <div className="flex gap-2">
                <Input
                  aria-label="Yield count"
                  inputMode="numeric"
                  value={String(draft.yieldCount)}
                  onChange={(e) => {
                    const digits = e.currentTarget.value.replaceAll(/\D/g, "").slice(0, 2)
                    setDraft((d) => ({ ...d, yieldCount: Number(digits) || 1 }))
                    setChanged(true)
                  }}
                  className="w-24"
                />
                <Input
                  aria-label="Yield unit"
                  value={draft.yieldNoun}
                  onChange={(e) => {
                    const value = e.currentTarget.value
                    setDraft((d) => ({ ...d, yieldNoun: value }))
                    setChanged(true)
                  }}
                />
              </div>
            ) : currentSpot.field === "step" || currentSpot.field === "tip" ? (
              <Textarea
                aria-label={valueLabel}
                rows={3}
                value={draft.text}
                onChange={(e) => {
                  const value = e.currentTarget.value
                  setDraft((d) => ({ ...d, text: value }))
                  setChanged(true)
                }}
              />
            ) : (
              <Input
                aria-label={valueLabel}
                value={draft.text}
                onChange={(e) => {
                  const value = e.currentTarget.value
                  setDraft((d) => ({ ...d, text: value }))
                  setChanged(true)
                }}
              />
            )}
          </div>
        ) : (
          <button
            type="button"
            data-testid="spot-value-button"
            onClick={() => setEditing(true)}
            className="flex flex-col items-start gap-1 rounded-xl border border-dashed border-amber-500/60 bg-amber-50/40 p-3 text-left transition-colors hover:bg-amber-50/80 dark:bg-amber-950/20"
          >
            <span className="text-lg font-medium text-foreground">{displayValue}</span>
            <span className="text-xs text-muted-foreground">Tap to edit</span>
          </button>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2 pt-2">
        <Button
          type="button"
          disabled={busy}
          className="h-14 rounded-full text-base"
          onClick={() => void handlePrimary()}
        >
          {changed ? "Next" : "Looks right"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          className="h-11 rounded-full text-sm text-muted-foreground"
          onClick={handleSkipOne}
        >
          Skip
        </Button>
      </div>
    </section>
  )
}
