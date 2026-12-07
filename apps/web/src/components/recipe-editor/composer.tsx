import { Button } from "@recipe-dock/ui/components/button"
import { PlusIcon } from "@recipe-dock/ui/components/icons"
import type { FormEvent, ReactNode } from "react"

import { FieldProblem } from "./parts.tsx"

/**
 * The add-one-more box pinned above the editor's bottom bar on the
 * Ingredients and Steps screens. The add button is never disabled: pressing
 * it with nothing typed says what to do instead.
 */
export const Composer = ({
  onSubmit,
  problem,
  controls,
  addLabel,
  children,
}: {
  readonly onSubmit: (event: FormEvent) => void
  readonly problem: string | null
  readonly controls?: ReactNode
  readonly addLabel: string
  readonly children: ReactNode
}) => (
  <form
    onSubmit={onSubmit}
    noValidate
    className="sticky bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-10 -mx-1 mt-auto flex flex-col gap-2 rounded-2xl border bg-card p-3 shadow-sm"
  >
    <FieldProblem message={problem} />
    {controls}
    <div className="flex items-end gap-2">
      {children}
      <Button type="submit" size="icon-lg" className="size-12 rounded-xl" aria-label={addLabel}>
        <PlusIcon className="size-6" />
      </Button>
    </div>
  </form>
)
