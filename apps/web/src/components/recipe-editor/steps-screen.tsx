import { recipeLimits } from "@recipe-dock/domain/recipe-limits"
import { Button } from "@recipe-dock/ui/components/button"
import { Trash2Icon } from "@recipe-dock/ui/components/icons"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { cn } from "@recipe-dock/ui/lib/utils"
import { type KeyboardEvent, useState } from "react"

import type { RecipeContent } from "../../lib/api.ts"
import { Composer } from "./composer.tsx"
import { newPartId } from "./editor-model.ts"
import { FieldProblem, LabelRow, Question } from "./parts.tsx"
import type { ScreenProps } from "./question-screens.tsx"

type Step = RecipeContent["steps"][number]

const tooLong = (text: string) => text.trim().length > recipeLimits.stepText

const StepComposer = ({
  onAdd,
  problem,
}: {
  readonly onAdd: (text: string) => void
  readonly problem: string | null
}) => {
  const [text, setText] = useState("")
  const [emptyError, setEmptyError] = useState(false)
  const add = (event: { readonly preventDefault: () => void }) => {
    event.preventDefault()
    if (text.trim() === "") {
      setEmptyError(true)
      return
    }
    onAdd(text.trim())
    setText("")
    setEmptyError(false)
  }
  return (
    <Composer
      onSubmit={add}
      problem={emptyError ? "Write the step to add it" : problem}
      addLabel="Add step"
    >
      <Textarea
        aria-label="Describe the next step"
        placeholder="Describe the next step"
        rows={1}
        value={text}
        onChange={(event) => {
          setText(event.currentTarget.value)
          setEmptyError(false)
        }}
        onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
          if (event.key === "Enter" && !event.shiftKey) add(event)
        }}
        enterKeyHint="send"
        className="min-h-12 flex-1 text-base md:text-base"
      />
    </Composer>
  )
}

const StepSheet = ({
  step,
  number,
  onChange,
  onDelete,
  onClose,
}: {
  readonly step: Step | undefined
  readonly number: number
  readonly onChange: (text: string) => void
  readonly onDelete: () => void
  readonly onClose: () => void
}) => (
  <Sheet open={step !== undefined} onOpenChange={(open) => (open ? undefined : onClose())}>
    <SheetContent
      side="bottom"
      showCloseButton={false}
      className="mx-auto max-w-xl rounded-t-3xl p-5"
    >
      {step === undefined ? null : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <SheetTitle className="font-serif text-2xl">Step {number}</SheetTitle>
            <Button
              type="button"
              variant="destructive"
              size="icon-lg"
              className="rounded-full"
              aria-label="Delete step"
              onClick={onDelete}
            >
              <Trash2Icon />
            </Button>
          </div>
          <div className="flex flex-col gap-2">
            <LabelRow
              htmlFor="step-text"
              count={{ value: step.text.trim().length, max: recipeLimits.stepText }}
            >
              What to do
            </LabelRow>
            <Textarea
              id="step-text"
              rows={4}
              value={step.text}
              onChange={(event) => onChange(event.currentTarget.value)}
              aria-invalid={tooLong(step.text) ? true : undefined}
              className="text-base md:text-base"
            />
            <FieldProblem
              message={
                tooLong(step.text)
                  ? "Too long to read at a glance. Keep it to 250 characters."
                  : null
              }
            />
          </div>
          <Button type="button" size="lg" className="h-12 text-base" onClick={onClose}>
            Done
          </Button>
        </div>
      )}
    </SheetContent>
  </Sheet>
)

export const StepsScreen = ({ content, change, problem }: ScreenProps) => {
  const [editing, setEditing] = useState<string | null>(null)
  const { steps } = content
  const index = steps.findIndex(({ id }) => id === editing)
  return (
    <>
      <Question>How do you make it?</Question>
      {steps.length === 0 ? null : (
        <ol aria-label="Steps" className="flex flex-col gap-2">
          {steps.map((step, i) => (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => setEditing(step.id)}
                className={cn(
                  "flex w-full items-start gap-3 rounded-2xl border bg-card p-4 text-left text-base hover:bg-muted",
                  tooLong(step.text) && "border-destructive",
                )}
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  {i + 1}
                </span>
                <span className="flex flex-col gap-1">
                  <span>{step.text}</span>
                  {tooLong(step.text) ? (
                    <span className="text-sm text-destructive">
                      Too long ({step.text.trim().length}/{recipeLimits.stepText})
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <StepComposer
        problem={problem?.field === "steps" ? problem.message : null}
        onAdd={(text) => change({ steps: [...steps, { id: newPartId(), text, ingredients: [] }] })}
      />
      <StepSheet
        step={steps[index]}
        number={index + 1}
        onChange={(text) =>
          change({ steps: steps.map((s) => (s.id === editing ? { ...s, text } : s)) })
        }
        onDelete={() => {
          change({ steps: steps.filter(({ id }) => id !== editing) })
          setEditing(null)
        }}
        onClose={() => setEditing(null)}
      />
    </>
  )
}
