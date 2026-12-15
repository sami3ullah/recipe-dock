import { Drawing, type Technique } from "@recipe-dock/ui/components/drawing"
import type { ReactNode } from "react"

/**
 * The one way a screen says it has nothing to show yet: a technique drawing,
 * a short serif line and a gentle hint, in the house voice.
 */
export const EmptyState = ({
  technique,
  title,
  children,
}: {
  readonly technique: Technique
  readonly title: string
  readonly children?: ReactNode
}) => (
  <section className="flex flex-col items-center gap-3 rounded-2xl bg-sunken px-6 py-10 text-center">
    <Drawing technique={technique} className="h-24 w-32 text-draw" />
    <p className="font-serif text-xl">{title}</p>
    {children === undefined ? null : (
      <div className="max-w-sm text-muted-foreground">{children}</div>
    )}
  </section>
)
