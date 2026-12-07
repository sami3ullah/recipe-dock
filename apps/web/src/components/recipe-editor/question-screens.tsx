import { totalTimePresets } from "@recipe-dock/domain/recipe-total-time"
import { recipeLimits, yieldLimits, yieldNouns } from "@recipe-dock/domain/recipe-limits"
import { Button } from "@recipe-dock/ui/components/button"
import { CameraIcon, MinusIcon, PlusIcon } from "@recipe-dock/ui/components/icons"
import { Input } from "@recipe-dock/ui/components/input"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { useState } from "react"

import type { RecipeContent } from "../../lib/api.ts"
import type { Problem } from "./editor-model.ts"
import { FieldProblem, LabelRow, OptionChip, Question } from "./parts.tsx"

export interface ScreenProps {
  readonly content: RecipeContent
  readonly change: (changes: Partial<RecipeContent>) => void
  /** The problem to show, once the Member has pressed Continue. */
  readonly problem: Problem | null
}

const messageFor = (problem: Problem | null, field: Problem["field"]) =>
  problem?.field === field ? problem.message : null

export const NameScreen = ({ content, change, problem }: ScreenProps) => {
  const titleError = messageFor(problem, "title")
  const descriptionError = messageFor(problem, "description")
  return (
    <>
      <Question>Name and describe it</Question>
      <div className="flex flex-col gap-2">
        <LabelRow
          htmlFor="recipe-title"
          count={{ value: content.title.trim().length, max: recipeLimits.title }}
        >
          Recipe name
        </LabelRow>
        <Input
          id="recipe-title"
          value={content.title}
          onChange={(event) => change({ title: event.currentTarget.value })}
          placeholder="Chicken mayo sandwiches"
          autoCapitalize="sentences"
          enterKeyHint="next"
          aria-invalid={titleError === null ? undefined : true}
          aria-describedby={titleError === null ? undefined : "recipe-title-error"}
          className="h-12 text-lg md:text-lg"
        />
        <FieldProblem id="recipe-title-error" message={titleError} />
      </div>
      <div className="flex flex-col gap-2">
        <LabelRow
          htmlFor="recipe-description"
          optional
          count={{ value: content.description.trim().length, max: recipeLimits.description }}
        >
          Description
        </LabelRow>
        <Textarea
          id="recipe-description"
          rows={3}
          value={content.description}
          onChange={(event) => change({ description: event.currentTarget.value })}
          placeholder="Where it comes from, how it tastes, when you make it"
          aria-invalid={descriptionError === null ? undefined : true}
          className="min-h-24 text-lg md:text-lg"
        />
        <FieldProblem message={descriptionError} />
      </div>
    </>
  )
}

const clamp = (n: number) => Math.min(yieldLimits.max, Math.max(yieldLimits.min, n))

const isKnownNoun = (noun: string) => (yieldNouns as ReadonlyArray<string>).includes(noun)

export const ServingsScreen = ({ content, change, problem }: ScreenProps) => {
  const current = content.yield ?? { count: 1, noun: "servings" }
  const [somethingElse, setSomethingElse] = useState(!isKnownNoun(current.noun))
  const setYield = (changes: Partial<typeof current>) =>
    change({ yield: { ...current, ...changes } })
  return (
    <>
      <Question>How many servings or pieces does it make?</Question>
      <div className="flex flex-col gap-2">
        <LabelRow htmlFor="yield-count">How many</LabelRow>
        <div className="flex items-center justify-center gap-4">
          <Button
            type="button"
            variant="outline"
            className="size-12 rounded-xl"
            aria-label="Fewer"
            onClick={() => setYield({ count: clamp(current.count - 1) })}
          >
            <MinusIcon className="size-5" />
          </Button>
          <input
            id="yield-count"
            inputMode="numeric"
            value={Number.isNaN(current.count) ? "" : String(current.count)}
            onChange={(event) => {
              const digits = event.currentTarget.value.replaceAll(/\D/g, "").slice(0, 2)
              setYield({ count: digits === "" ? Number.NaN : Number(digits) })
            }}
            className="w-20 bg-transparent text-center font-serif text-5xl outline-none focus-visible:underline"
          />
          <Button
            type="button"
            variant="outline"
            className="size-12 rounded-xl"
            aria-label="More"
            onClick={() => setYield({ count: clamp((current.count || 0) + 1) })}
          >
            <PlusIcon className="size-5" />
          </Button>
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Of what</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {yieldNouns.map((noun) => (
            <OptionChip
              key={noun}
              name="yield-noun"
              value={noun}
              checked={!somethingElse && current.noun === noun}
              onChange={() => {
                setSomethingElse(false)
                setYield({ noun })
              }}
            >
              {noun}
            </OptionChip>
          ))}
          <OptionChip
            name="yield-noun"
            value=""
            checked={somethingElse}
            onChange={() => {
              setSomethingElse(true)
              setYield({ noun: "" })
            }}
          >
            Something else
          </OptionChip>
        </div>
      </fieldset>
      {somethingElse ? (
        <div className="flex flex-col gap-2">
          <LabelRow htmlFor="yield-noun-other">What are you counting?</LabelRow>
          <Input
            id="yield-noun-other"
            value={current.noun}
            maxLength={yieldLimits.noun}
            onChange={(event) => setYield({ noun: event.currentTarget.value })}
            placeholder="Parathas"
            className="h-12 text-base"
          />
        </div>
      ) : null}
      <FieldProblem message={messageFor(problem, "yield")} />
    </>
  )
}

export const TimeScreen = ({ content, change, problem }: ScreenProps) => (
  <>
    <Question>How long does it take?</Question>
    <fieldset>
      <legend className="sr-only">Total Time</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {totalTimePresets.map(({ minutes, label }) => (
          <OptionChip
            key={minutes}
            name="total-time"
            value={String(minutes)}
            checked={content.totalTime === minutes}
            onChange={() => change({ totalTime: minutes })}
          >
            {label}
          </OptionChip>
        ))}
      </div>
    </fieldset>
    <p className="text-sm text-muted-foreground">
      From start to finish, including any chilling or resting.
    </p>
    <FieldProblem message={messageFor(problem, "time")} />
  </>
)

/** Cover Photo and Tags arrive with the editor's extras; the screen keeps its place. */
export const PhotoScreen = () => (
  <>
    <Question>Photo and tags</Question>
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-card px-6 py-10 text-center text-muted-foreground">
      <CameraIcon className="size-8" aria-hidden="true" />
      <p className="font-medium text-foreground">Cover photos and tags are coming soon</p>
      <p className="text-sm">You'll be able to add them here.</p>
    </div>
  </>
)
