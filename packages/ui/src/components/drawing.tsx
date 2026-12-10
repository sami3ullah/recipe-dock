import { cn } from "cn"
import type * as React from "react"

import type { Technique } from "#drawings/techniques"
import { techniqueNames, techniqueSvg } from "#drawings/techniques"

type DrawingProps = Omit<React.ComponentProps<"svg">, "children"> & {
  readonly technique: Technique
  /** Freezes the loop, e.g. for background doodles. Reduced motion always freezes it. */
  readonly still?: boolean
  /** Describes the drawing to screen readers; decorative (hidden) when omitted. */
  readonly label?: boolean
}

/**
 * One technique drawing in the house style. Its colour is `currentColor`, so
 * set `text-primary`, `text-ember` or similar on it or a parent.
 */
function Drawing({ technique, still = false, label = false, className, ...props }: DrawingProps) {
  return (
    <svg
      viewBox="0 0 200 150"
      data-slot="drawing"
      data-still={still ? "" : undefined}
      className={cn("rd-drawing", className)}
      {...(label
        ? { role: "img", "aria-label": techniqueNames[technique] }
        : { "aria-hidden": true })}
      {...props}
    >
      {/* Static markup from techniques.ts, never user input. */}
      <g dangerouslySetInnerHTML={{ __html: techniqueSvg[technique] }} />
    </svg>
  )
}

export { Drawing }
export type { Technique }
export { techniques } from "#drawings/techniques"
