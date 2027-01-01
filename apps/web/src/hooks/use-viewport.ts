import { useEffect } from "react"

export function useScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked || typeof document === "undefined") return undefined
    const prevHtmlOverflow = document.documentElement.style.overflow
    const prevBodyOverflow = document.body.style.overflow
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior
    document.documentElement.style.overflow = "hidden"
    document.body.style.overflow = "hidden"
    document.documentElement.style.overscrollBehavior = "contain"
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow
      document.body.style.overflow = prevBodyOverflow
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll
    }
  }, [locked])
}

export function useEscapeKey(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active || typeof window === "undefined") return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEscape()
    }
    // oxlint-disable-next-line recipe-dock/no-global-key-listener -- Shared Escape handler for legacy custom filter sheets until migrated to @recipe-dock/ui Sheet.
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [active, onEscape])
}
