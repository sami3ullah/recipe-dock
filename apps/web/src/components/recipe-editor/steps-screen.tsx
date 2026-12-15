import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core"
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { recipeLimits } from "@recipe-dock/domain/recipe-limits"
import {
  matchStepIngredients,
  mentionsAmount,
  splitStepText,
} from "@recipe-dock/domain/step-ingredients"
import { detectStepTimers } from "@recipe-dock/domain/step-timers"
import { Button } from "@recipe-dock/ui/components/button"
import {
  CheckIcon,
  GripVerticalIcon,
  ScissorsIcon,
  TimerIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "@recipe-dock/ui/components/icons"
import { Input } from "@recipe-dock/ui/components/input"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { Textarea } from "@recipe-dock/ui/components/textarea"
import { cn } from "@recipe-dock/ui/lib/utils"
import { type KeyboardEvent, useState } from "react"

import type { EditorContent, Step } from "../../lib/api.ts"
import { amountText } from "../../lib/recipe-text.ts"
import { Composer } from "./composer.tsx"
import { newPartId } from "./editor-model.ts"
import { FieldProblem, LabelRow, Question } from "./parts.tsx"
import type { ScreenProps } from "./question-screens.tsx"
import { TipList } from "./tips.tsx"

type Ingredient = EditorContent["ingredients"][number]
type Link = Step["ingredients"][number]

const tooLong = (text: string) => text.trim().length > recipeLimits.stepText

const linksFor = (text: string, ingredients: ReadonlyArray<Ingredient>): ReadonlyArray<Link> =>
  matchStepIngredients(text, ingredients).map((ingredientId) => ({ ingredientId, amount: null }))

/**
 * New text keeps the Member's links and adds the Ingredients it newly
 * mentions. An Ingredient the Member unlinked stays unlinked while the text
 * that mentioned it stays.
 */
const relink = (step: Step, text: string, ingredients: ReadonlyArray<Ingredient>): Step => {
  const before = new Set(matchStepIngredients(step.text, ingredients))
  const linked = new Set(step.ingredients.map(({ ingredientId }) => ingredientId))
  const added = matchStepIngredients(text, ingredients).filter(
    (id) => !before.has(id) && !linked.has(id),
  )
  const detectedCount = detectStepTimers(text).length
  const disabledTimers = step.disabledTimers.filter((i) => i < detectedCount)
  return {
    ...step,
    text,
    ingredients: [
      ...step.ingredients,
      ...added.map((ingredientId) => ({ ingredientId, amount: null })),
    ],
    disabledTimers,
  }
}

const toggleDisabledTimer = (step: Step, timerIndex: number): Step => {
  const isDisabled = step.disabledTimers.includes(timerIndex)
  const disabledTimers = isDisabled
    ? step.disabledTimers.filter((i) => i !== timerIndex)
    : [...step.disabledTimers, timerIndex].toSorted((a, b) => a - b)
  return { ...step, disabledTimers }
}

/** Detected Timers under a Step, each switchable off by the owner (#46). */
const StepTimerChips = ({
  step,
  onToggle,
  className,
}: {
  readonly step: Step
  readonly onToggle: (index: number) => void
  readonly className?: string
}) => {
  const detected = detectStepTimers(step.text)
  if (detected.length === 0) return null
  const disabled = new Set(step.disabledTimers)
  return (
    <fieldset
      aria-label="Detected timers"
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      {detected.map((timer) => {
        const enabled = !disabled.has(timer.index)
        return (
          <button
            key={timer.index}
            type="button"
            aria-pressed={enabled}
            aria-label={enabled ? `Timer ${timer.label} on` : `Timer ${timer.label} off`}
            data-testid="step-timer-chip"
            onClick={() => onToggle(timer.index)}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              enabled
                ? "border-primary/35 bg-primary/10 text-primary hover:bg-primary/18"
                : "border-border bg-muted/60 text-muted-foreground line-through hover:bg-muted",
            )}
          >
            <TimerIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{timer.label}</span>
          </button>
        )
      })}
    </fieldset>
  )
}

/** "Split in two": the second half becomes a new Step after it, taking the links only it mentions. */
const split = (step: Step, ingredients: ReadonlyArray<Ingredient>): ReadonlyArray<Step> => {
  const halves = splitStepText(step.text)
  if (halves === null) return [step]
  const [first, second] = halves
  const inFirst = new Set(matchStepIngredients(first, ingredients))
  const inSecond = new Set(matchStepIngredients(second, ingredients))
  const moves = ({ ingredientId }: Link) => inSecond.has(ingredientId) && !inFirst.has(ingredientId)
  return [
    {
      ...step,
      text: first,
      ingredients: step.ingredients.filter((link) => !moves(link)),
      disabledTimers: [],
    },
    {
      id: newPartId(),
      text: second,
      ingredients: step.ingredients.filter(moves),
      tips: [],
      disabledTimers: [],
    },
  ]
}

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

const amountOf = (value: string): Link["amount"] => {
  const amount = Number(value.replace(",", "."))
  return value.trim() === "" || !Number.isFinite(amount) || amount <= 0
    ? null
    : { amount, upTo: null }
}

/** Which Ingredients this Step uses, each with an optional amount used in this Step. */
const StepIngredients = ({
  step,
  ingredients,
  onChange,
}: {
  readonly step: Step
  readonly ingredients: ReadonlyArray<Ingredient>
  readonly onChange: (links: ReadonlyArray<Link>) => void
}) => {
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({})
  if (ingredients.length === 0) return null
  const linked = new Map(step.ingredients.map((link) => [link.ingredientId, link]))
  const toggle = (id: string) =>
    onChange(
      linked.has(id)
        ? step.ingredients.filter(({ ingredientId }) => ingredientId !== id)
        : [...step.ingredients, { ingredientId: id, amount: null }],
    )
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Ingredients in this step</legend>
      <div className="flex flex-wrap gap-1.5">
        {ingredients.map((ingredient) => {
          const on = linked.has(ingredient.id)
          return (
            <button
              key={ingredient.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(ingredient.id)}
              className={cn(
                "flex h-9 items-center gap-1 rounded-full border px-3 text-sm transition-colors hover:bg-muted",
                on && "border-primary bg-blush text-brand-text hover:bg-blush dark:bg-accent",
              )}
            >
              {on ? <CheckIcon className="size-3.5" aria-hidden="true" /> : null}
              {ingredient.name.trim() === "" ? "No name" : ingredient.name}
            </button>
          )
        })}
      </div>
      {step.ingredients.map((link) => {
        const ingredient = ingredients.find(({ id }) => id === link.ingredientId)
        if (ingredient === undefined) return null
        const id = `step-amount-${ingredient.id}`
        return (
          <div key={link.ingredientId} className="flex items-center gap-3">
            <label htmlFor={id} className="flex-1 text-sm">
              {ingredient.name} <span className="text-muted-foreground">used here</span>
            </label>
            <Input
              id={id}
              inputMode="decimal"
              placeholder={
                ingredient.quantity === null ? "All" : `All ${amountText(ingredient.quantity)}`
              }
              value={typed[link.ingredientId] ?? amountText(link.amount)}
              onChange={(event) => {
                const value = event.currentTarget.value
                setTyped((t) => ({ ...t, [link.ingredientId]: value }))
                onChange(
                  step.ingredients.map((l) =>
                    l.ingredientId === link.ingredientId ? { ...l, amount: amountOf(value) } : l,
                  ),
                )
              }}
              className="h-10 w-28 text-base md:text-base"
            />
            <span className="w-12 text-sm text-muted-foreground">{ingredient.unit ?? ""}</span>
          </div>
        )
      })}
    </fieldset>
  )
}

const StepSheet = ({
  content,
  step,
  number,
  onChange,
  onTips,
  onSplit,
  onDelete,
  onClose,
}: {
  readonly content: EditorContent
  readonly step: Step | undefined
  readonly number: number
  readonly onChange: (step: Step) => void
  readonly onTips: (changes: Pick<EditorContent, "tips" | "steps">) => void
  readonly onSplit: () => void
  readonly onDelete: () => void
  readonly onClose: () => void
}) => (
  <Sheet open={step !== undefined} onOpenChange={(open) => (open ? undefined : onClose())}>
    <SheetContent
      side="bottom"
      showCloseButton={false}
      className="mx-auto max-h-[92dvh] max-w-xl gap-0 rounded-t-3xl p-0"
    >
      {step === undefined ? null : (
        <>
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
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
          <div className="flex flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-4">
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
                onChange={(event) =>
                  onChange(relink(step, event.currentTarget.value, content.ingredients))
                }
                aria-invalid={tooLong(step.text) ? true : undefined}
                className="text-base md:text-base"
              />
              <FieldProblem
                message={
                  tooLong(step.text)
                    ? "Too long to read at a glance. Keep it to 250 characters, or split it in two."
                    : null
                }
              />
              {splitStepText(step.text) === null ? null : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 self-start"
                  onClick={onSplit}
                >
                  <ScissorsIcon className="size-4" />
                  Split in two
                </Button>
              )}
              {mentionsAmount(step.text) ? (
                <p className="text-sm text-muted-foreground">
                  Tip: link the ingredient below and set the amount used here, rather than writing
                  it in the step. Linked amounts change when someone cooks for more people.
                </p>
              ) : null}
              {detectStepTimers(step.text).length > 0 ? (
                <div className="flex flex-col gap-1.5 pt-1">
                  <span className="text-xs text-muted-foreground">
                    Timers found in this step (tap to switch off)
                  </span>
                  <StepTimerChips
                    step={step}
                    onToggle={(timerIndex) => onChange(toggleDisabledTimer(step, timerIndex))}
                  />
                </div>
              ) : null}
            </div>
            <StepIngredients
              key={step.id}
              step={step}
              ingredients={content.ingredients}
              onChange={(ingredients) => onChange({ ...step, ingredients })}
            />
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Tips and warnings</span>
              <TipList
                content={content}
                place={{ step: step.id }}
                label={`Tips for step ${number}`}
                onChange={onTips}
              />
            </div>
          </div>
          <div className="border-t px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
            <Button type="button" size="lg" className="h-12 w-full text-base" onClick={onClose}>
              Done
            </Button>
          </div>
        </>
      )}
    </SheetContent>
  </Sheet>
)

const StepCard = ({
  step,
  number,
  ingredients,
  onOpen,
  onToggleTimer,
}: {
  readonly step: Step
  readonly number: number
  readonly ingredients: ReadonlyArray<Ingredient>
  readonly onOpen: () => void
  readonly onToggleTimer: (timerIndex: number) => void
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: step.id })
  const used = step.ingredients
    .map(({ ingredientId }) => ingredients.find(({ id }) => id === ingredientId)?.name)
    .filter((name): name is string => name !== undefined && name.trim() !== "")
  const warnings = step.tips.filter(({ kind, text }) => kind === "warning" && text.trim() !== "")
  const hasTimers = detectStepTimers(step.text).length > 0
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex flex-col rounded-2xl border bg-card",
        tooLong(step.text) && "border-destructive",
        isDragging && "relative z-10 shadow-lg",
      )}
    >
      <div className="flex items-stretch">
        <button
          type="button"
          ref={setActivatorNodeRef}
          aria-label={`Move step ${number}`}
          className="flex w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-l-2xl text-muted-foreground hover:bg-muted active:cursor-grabbing"
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon className="size-4" />
        </button>
        <button
          type="button"
          onClick={onOpen}
          className="flex flex-1 items-start gap-3 rounded-r-2xl py-4 pr-4 text-left text-base hover:bg-muted"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            {number}
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            <span>{step.text}</span>
            {tooLong(step.text) ? (
              <span className="text-sm text-destructive">
                Too long ({step.text.trim().length}/{recipeLimits.stepText})
              </span>
            ) : null}
            {used.length === 0 ? null : (
              <span className="text-sm text-muted-foreground">Uses {used.join(", ")}</span>
            )}
            {warnings.map((tip) => (
              <span key={tip.id} className="flex items-center gap-1 text-sm text-warning">
                <TriangleAlertIcon className="size-3.5 shrink-0" aria-hidden="true" />
                {tip.text}
              </span>
            ))}
          </span>
        </button>
      </div>
      {hasTimers ? (
        <StepTimerChips
          step={step}
          onToggle={onToggleTimer}
          className="border-t border-border/60 py-2.5 pr-4 pl-[4.75rem]"
        />
      ) : null}
    </li>
  )
}

export const StepsScreen = ({ content, change, problem }: ScreenProps) => {
  const [editing, setEditing] = useState<string | null>(null)
  const { steps, ingredients } = content
  const index = steps.findIndex(({ id }) => id === editing)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const update = (next: Step) => change({ steps: steps.map((s) => (s.id === next.id ? next : s)) })
  const reorder = ({ active, over }: DragEndEvent) => {
    if (over === null || active.id === over.id) return
    const from = steps.findIndex(({ id }) => id === active.id)
    const to = steps.findIndex(({ id }) => id === over.id)
    if (from !== -1 && to !== -1) change({ steps: arrayMove([...steps], from, to) })
  }

  return (
    <>
      <Question>How do you make it?</Question>
      {steps.length === 0 ? null : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={reorder}
          accessibility={{
            screenReaderInstructions: {
              draggable:
                "To move a step, press space or enter, use the arrow keys, then press space or enter again.",
            },
          }}
        >
          <SortableContext items={steps.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
            <ol aria-label="Steps" className="flex flex-col gap-2">
              {steps.map((step, i) => (
                <StepCard
                  key={step.id}
                  step={step}
                  number={i + 1}
                  ingredients={ingredients}
                  onOpen={() => setEditing(step.id)}
                  onToggleTimer={(timerIndex) => update(toggleDisabledTimer(step, timerIndex))}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
      <section aria-labelledby="recipe-tips-heading" className="flex flex-col gap-2">
        <h2 id="recipe-tips-heading" className="text-sm font-medium">
          Tips for the whole recipe{" "}
          <span className="font-normal text-muted-foreground">optional</span>
        </h2>
        <TipList content={content} place="recipe" label="Recipe tips" onChange={change} />
      </section>
      <StepComposer
        problem={problem?.field === "steps" ? problem.message : null}
        onAdd={(text) =>
          change({
            steps: [
              ...steps,
              {
                id: newPartId(),
                text,
                ingredients: linksFor(text, ingredients),
                tips: [],
                disabledTimers: [],
              },
            ],
          })
        }
      />
      <StepSheet
        content={content}
        step={steps[index]}
        number={index + 1}
        onChange={update}
        onTips={change}
        onSplit={() => {
          const step = steps[index]
          if (step === undefined) return
          change({ steps: steps.flatMap((s) => (s.id === step.id ? split(s, ingredients) : [s])) })
        }}
        onDelete={() => {
          change({ steps: steps.filter(({ id }) => id !== editing) })
          setEditing(null)
        }}
        onClose={() => setEditing(null)}
      />
    </>
  )
}
