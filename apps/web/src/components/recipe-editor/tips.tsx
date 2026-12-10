import { tipLimits } from "@recipe-dock/domain/recipe-limits"
import {
  LightbulbIcon,
  PlusIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "@recipe-dock/ui/components/icons"
import { Button } from "@recipe-dock/ui/components/button"
import { NativeSelect, NativeSelectOption } from "@recipe-dock/ui/components/native-select"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useEffect, useRef, useState } from "react"

import type { EditorContent, Tip } from "../../lib/api.ts"
import { newPartId } from "./editor-model.ts"

/** Where a Tip sits: under a Step (its id) or on the whole Recipe. */
export type TipPlace = { readonly step: string } | "recipe"

const tipsAt = (content: EditorContent, place: TipPlace): ReadonlyArray<Tip> =>
  place === "recipe"
    ? content.tips
    : (content.steps.find(({ id }) => id === place.step)?.tips ?? [])

const withTipsAt = (
  content: EditorContent,
  place: TipPlace,
  tips: ReadonlyArray<Tip>,
): Pick<EditorContent, "tips" | "steps"> =>
  place === "recipe"
    ? { tips, steps: content.steps }
    : {
        tips: content.tips,
        steps: content.steps.map((step) => (step.id === place.step ? { ...step, tips } : step)),
      }

/** Moves a Tip to the end of another Step's Tips, or the Recipe's. */
export const moveTip = (
  content: EditorContent,
  from: TipPlace,
  tipId: string,
  to: TipPlace,
): Pick<EditorContent, "tips" | "steps"> => {
  const tip = tipsAt(content, from).find(({ id }) => id === tipId)
  if (tip === undefined) return content
  const removed = {
    ...content,
    ...withTipsAt(
      content,
      from,
      tipsAt(content, from).filter(({ id }) => id !== tipId),
    ),
  }
  return withTipsAt(removed, to, [...tipsAt(removed, to), tip])
}

const swap = <T,>(list: ReadonlyArray<T>, i: number, j: number): ReadonlyArray<T> => {
  const next = [...list]
  const [a, b] = [next[i], next[j]]
  if (a === undefined || b === undefined) return list
  next[i] = b
  next[j] = a
  return next
}

const placeKey = (place: TipPlace) => (place === "recipe" ? "recipe" : `step:${place.step}`)

const TipRow = ({
  tip,
  index,
  count,
  places,
  focusOnMount,
  onChange,
  onDelete,
  onReorder,
  onMove,
}: {
  readonly tip: Tip
  readonly index: number
  readonly count: number
  readonly places: ReadonlyArray<{ readonly place: TipPlace; readonly label: string }>
  readonly focusOnMount: boolean
  readonly onChange: (tip: Tip) => void
  readonly onDelete: () => void
  readonly onReorder: (to: number) => void
  readonly onMove: (place: TipPlace) => void
}) => {
  const warning = tip.kind === "warning"
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focusOnMount) input.current?.focus()
  }, [focusOnMount])
  const what = warning ? "warning" : "tip"
  return (
    <li
      className={cn(
        "flex items-center gap-1.5 rounded-xl py-1 pr-1 pl-1.5",
        warning ? "bg-warning-soft" : "bg-sunken",
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("shrink-0 rounded-full", warning && "text-warning")}
        aria-label={warning ? "Make it a tip" : "Make it a warning"}
        title={warning ? "Warning: tap to make it a tip" : "Tip: tap to make it a warning"}
        onClick={() => onChange({ ...tip, kind: warning ? "advice" : "warning" })}
      >
        {warning ? <TriangleAlertIcon className="size-4" /> : <LightbulbIcon className="size-4" />}
      </Button>
      <input
        ref={input}
        aria-label={warning ? "Warning" : "Tip"}
        value={tip.text}
        maxLength={tipLimits.text}
        placeholder={warning ? "What could go wrong?" : "A bit of advice"}
        onChange={(event) => onChange({ ...tip, text: event.currentTarget.value })}
        className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
      />
      <NativeSelect
        size="sm"
        aria-label={`Move ${what}`}
        value=""
        onChange={(event) => {
          const choice = event.currentTarget.value
          if (choice === "up") onReorder(index - 1)
          else if (choice === "down") onReorder(index + 1)
          else {
            const target = places.find(({ place }) => placeKey(place) === choice)
            if (target !== undefined) onMove(target.place)
          }
        }}
        className="shrink-0 [&_select]:w-[4.5rem] [&_select]:border-transparent [&_select]:bg-transparent"
      >
        <NativeSelectOption value="">Move</NativeSelectOption>
        {index > 0 ? <NativeSelectOption value="up">Move up</NativeSelectOption> : null}
        {index < count - 1 ? <NativeSelectOption value="down">Move down</NativeSelectOption> : null}
        {places.map(({ place, label }) => (
          <NativeSelectOption key={placeKey(place)} value={placeKey(place)}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="shrink-0 rounded-full text-muted-foreground hover:text-destructive"
        aria-label={`Delete ${what}`}
        onClick={onDelete}
      >
        <Trash2Icon className="size-4" />
      </Button>
    </li>
  )
}

/**
 * Tips and Warnings for one place, with "+ Tip" and "+ Warning". Plain text,
 * up to 200 characters; empty ones are dropped when the Recipe is saved.
 */
export const TipList = ({
  content,
  place,
  label,
  onChange,
}: {
  readonly content: EditorContent
  readonly place: TipPlace
  readonly label: string
  readonly onChange: (changes: Pick<EditorContent, "tips" | "steps">) => void
}) => {
  const [added, setAdded] = useState<string | null>(null)
  const tips = tipsAt(content, place)
  const set = (next: ReadonlyArray<Tip>) => onChange(withTipsAt(content, place, next))
  const add = (kind: Tip["kind"]) => {
    const tip: Tip = { id: newPartId(), kind, text: "" }
    setAdded(tip.id)
    set([...tips, tip])
  }
  const places = [
    ...content.steps.map((step, i) => ({
      place: { step: step.id } as TipPlace,
      label: `To step ${i + 1}`,
    })),
    { place: "recipe" as TipPlace, label: "To the whole recipe" },
  ].filter(({ place: other }) => placeKey(other) !== placeKey(place))

  return (
    <div className="flex flex-col gap-2">
      {tips.length === 0 ? null : (
        <ul aria-label={label} className="flex flex-col gap-1.5">
          {tips.map((tip, i) => (
            <TipRow
              key={tip.id}
              tip={tip}
              index={i}
              count={tips.length}
              places={places}
              focusOnMount={tip.id === added}
              onChange={(next) => set(tips.map((t) => (t.id === tip.id ? next : t)))}
              onDelete={() => set(tips.filter(({ id }) => id !== tip.id))}
              onReorder={(to) => set(swap(tips, i, to))}
              onMove={(to) => onChange(moveTip(content, place, tip.id, to))}
            />
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          aria-label="Add a tip"
          onClick={() => add("advice")}
        >
          <PlusIcon className="size-4" />
          Tip
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          aria-label="Add a warning"
          onClick={() => add("warning")}
        >
          <PlusIcon className="size-4" />
          Warning
        </Button>
      </div>
    </div>
  )
}
