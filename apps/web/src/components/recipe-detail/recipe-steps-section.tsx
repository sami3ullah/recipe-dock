import { cn } from "@recipe-dock/ui/lib/utils"
import { useState } from "react"

import { editorContentOf, type Recipe } from "../../lib/api.ts"
import { TipNotes } from "../recipe-view.tsx"

/** Heirloom numbered Steps with quiet serif numerals and optional tap-to-focus dimming. */
export const RecipeStepsSection = ({
  recipe,
  headingLevel = 2,
  interactiveSteps = false,
}: {
  readonly recipe: Recipe
  readonly headingLevel?: 2 | 3
  readonly interactiveSteps?: boolean
}) => {
  const Heading = headingLevel === 2 ? "h2" : "h3"
  const content = editorContentOf(recipe)
  const [focusedStepId, setFocusedStepId] = useState<string | null>(null)
  if (content.steps.length === 0) return null

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <Heading className="font-serif text-2xl">Steps</Heading>
        {interactiveSteps ? (
          <span className="text-xs text-muted-foreground">
            {focusedStepId === null ? "Tap a step to focus" : "Tap again to show all"}
          </span>
        ) : null}
      </div>
      <ol aria-label="Steps" className="flex flex-col divide-y divide-border/60">
        {content.steps.map((step, i) => {
          const isFocused = focusedStepId === step.id
          const isDimmed = interactiveSteps && focusedStepId !== null && !isFocused
          const numeral = (
            <span
              aria-hidden="true"
              className={cn(
                "w-8 shrink-0 pt-0.5 font-serif text-2xl leading-none tabular-nums transition-colors duration-150",
                isFocused ? "text-brand-text" : "text-muted-foreground/75",
              )}
            >
              {i + 1}
            </span>
          )
          const hasTips = step.tips.some(({ text }) => text.trim() !== "")

          return (
            <li
              key={step.id}
              data-focused={isFocused ? "true" : undefined}
              className={cn(
                "flex flex-col gap-2 py-3.5 transition-opacity duration-200 ease-out first:pt-1 motion-reduce:transition-none",
                isDimmed && "opacity-35",
              )}
            >
              {interactiveSteps ? (
                <button
                  type="button"
                  aria-pressed={isFocused}
                  onClick={() => setFocusedStepId((prev) => (prev === step.id ? null : step.id))}
                  className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-xl px-2 py-1 text-left transition-colors duration-150 outline-none hover:bg-sunken/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {numeral}
                  <span className="min-w-0 flex-1 font-serif text-lg leading-relaxed text-foreground">
                    {step.text}
                  </span>
                </button>
              ) : (
                <div className="flex items-start gap-3">
                  {numeral}
                  <p className="min-w-0 flex-1 font-serif text-lg leading-relaxed text-foreground">
                    {step.text}
                  </p>
                </div>
              )}
              {hasTips ? (
                <div className="pl-11">
                  <TipNotes tips={step.tips} label={`Tips for step ${i + 1}`} />
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
