import { useSyncExternalStore } from "react"

/** Tailwind's `md` breakpoint, where the app shell switches to the desktop sidebar. */
const desktop = "(min-width: 768px)"

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(desktop)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/**
 * True on the desktop layout. For behaviour that differs, not just looks
 * (a sheet on phone, a popover on desktop); use `md:` classes for looks.
 */
export const useDesktop = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(desktop).matches,
    () => false,
  )
