import { cn } from "@recipe-dock/ui/lib/utils"
import type { ReactNode } from "react"

/** A screen's one question. */
export const Question = ({ children }: { readonly children: ReactNode }) => (
  <h1 className="font-serif text-3xl leading-tight md:text-4xl">{children}</h1>
)

/** Plain red text under the field, shown only after Continue or Publish. */
export const FieldProblem = ({
  id,
  message,
}: {
  readonly id?: string
  readonly message: string | null
}) =>
  message === null ? null : (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  )

/** A label row with an optional "optional" mark and a counter on the right. */
export const LabelRow = ({
  htmlFor,
  children,
  optional = false,
  count,
}: {
  readonly htmlFor?: string
  readonly children: ReactNode
  readonly optional?: boolean
  readonly count?: { readonly value: number; readonly max: number }
}) => (
  <div className="flex items-baseline justify-between gap-3 text-sm font-medium">
    <label htmlFor={htmlFor}>
      {children}
      {optional ? <span className="ml-1.5 font-normal text-muted-foreground">optional</span> : null}
    </label>
    {count === undefined ? null : (
      <span
        className={cn(
          "text-xs tabular-nums",
          count.value > count.max ? "font-semibold text-destructive" : "text-muted-foreground",
        )}
      >
        {count.value}/{count.max}
      </span>
    )}
  </div>
)

/**
 * A tap option that is a real radio button underneath, so it is reachable by
 * keyboard and screen readers, and styled like the prototype's chips.
 */
export const OptionChip = ({
  name,
  value,
  checked,
  onChange,
  children,
}: {
  readonly name: string
  readonly value: string
  readonly checked: boolean
  readonly onChange: () => void
  readonly children: ReactNode
}) => (
  <label
    className={cn(
      "relative flex h-12 cursor-pointer items-center justify-center rounded-xl border bg-card px-3 text-center font-medium transition-colors select-none hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
      checked && "border-primary bg-blush text-brand-text hover:bg-blush dark:bg-accent",
    )}
  >
    <input
      type="radio"
      name={name}
      value={value}
      checked={checked}
      onChange={onChange}
      className="absolute inset-0 cursor-pointer appearance-none rounded-xl opacity-0"
    />
    {children}
  </label>
)
