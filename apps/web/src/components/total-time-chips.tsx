import { totalTimeChips, type TotalTimeRange } from "@recipe-dock/domain/recipe-total-time"
import { XIcon } from "@recipe-dock/ui/components/icons"
import { cn } from "@recipe-dock/ui/lib/utils"

/**
 * One row of Total Time chips (15 min, 30 min, 1 h, 1-2 h, 2 h+).
 * Tapping the active chip again (or its ×) clears it. Sized to stay on one
 * row on a 390 px phone without wrapping or horizontal clipping.
 */
export const TotalTimeChips = ({
  value,
  onChange,
  className,
}: {
  readonly value: TotalTimeRange | null
  readonly onChange: (next: TotalTimeRange | null) => void
  readonly className?: string
}) => (
  <fieldset
    aria-label="Filter by Total Time"
    className={cn("m-0 flex flex-nowrap items-center gap-1.5 border-0 p-0", className)}
  >
    {totalTimeChips.map((chip) => {
      const active = value === chip.id
      return (
        <button
          key={chip.id}
          type="button"
          aria-pressed={active}
          onClick={() => onChange(active ? null : chip.id)}
          className={cn(
            "inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm",
            active
              ? "border-primary bg-primary px-2 py-1.5 text-primary-foreground sm:px-3"
              : "border-border bg-card px-2.5 py-1.5 text-foreground hover:bg-muted sm:px-3",
          )}
        >
          <span>{chip.label}</span>
          {active ? <XIcon className="size-3 shrink-0" aria-hidden="true" /> : null}
        </button>
      )
    })}
  </fieldset>
)
