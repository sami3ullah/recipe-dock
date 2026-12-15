import { useEffect } from "react"

type WakeLockSentinelLike = {
  release: () => Promise<void>
}

type NavigatorWithWakeLock = Navigator & {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>
  }
}

/**
 * Keeps the screen awake silently while Cook Mode is open, and re-requests
 * the Wake Lock whenever the tab becomes visible again. Errors are ignored
 * silently so unsupported browsers or low-battery policies never interrupt.
 */
export const useWakeLock = (active: boolean): void => {
  useEffect(() => {
    if (!active || typeof navigator === "undefined") return undefined
    const nav = navigator as NavigatorWithWakeLock
    if (nav.wakeLock === undefined) return undefined

    let sentinel: WakeLockSentinelLike | null = null
    let cancelled = false

    const acquire = async () => {
      if (cancelled || document.visibilityState !== "visible") return
      try {
        sentinel = (await nav.wakeLock?.request("screen")) ?? null
        if (cancelled && sentinel !== null) {
          await sentinel.release().catch(() => {})
          sentinel = null
        }
      } catch {
        // Silent: Wake Lock is best-effort.
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void acquire()
      }
    }

    void acquire()
    document.addEventListener("visibilitychange", onVisibilityChange)

    return () => {
      cancelled = true
      document.removeEventListener("visibilitychange", onVisibilityChange)
      if (sentinel !== null) {
        void sentinel.release().catch(() => {})
        sentinel = null
      }
    }
  }, [active])
}
