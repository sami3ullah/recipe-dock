import { cn } from "cn"
import type * as React from "react"

/** The mark: a "d" made of a ring and an upright stroke, with an Ember leaf, on a Terracotta circle. */
function LogoMark({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={cn("size-8 shrink-0", className)}
      {...props}
    >
      <circle cx="32" cy="32" r="32" fill="#c2491d" />
      <circle cx="28" cy="36" r="11" fill="none" stroke="#fff" strokeWidth="5" />
      <path d="M39 14v33" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <path d="M39 14c8 0 12 5 12 10-7 0-12-4-12-10z" fill="#e8833a" />
    </svg>
  )
}

/** The lowercase "recipedock" wordmark, with "dock" in the accent. */
function Wordmark({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn("font-wordmark text-[22px] leading-none tracking-[-0.03em]", className)}
      {...props}
    >
      recipe<span className="text-brand-text">dock</span>
    </span>
  )
}

/** Mark and wordmark together. The accessible name is "Recipe Dock". */
function Logo({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)} {...props}>
      <LogoMark />
      <Wordmark aria-hidden="true" />
      <span className="sr-only">Recipe Dock</span>
    </span>
  )
}

export { Logo, LogoMark, Wordmark }
