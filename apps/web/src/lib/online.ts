import { useSyncExternalStore } from "react"

export const OFFLINE_WRITE_MESSAGE = "You're offline. Reconnect to make changes."

export const isOnline = (): boolean => (typeof navigator === "undefined" ? true : navigator.onLine)

const subscribe = (listener: () => void) => {
  if (typeof window === "undefined") return () => {}
  window.addEventListener("online", listener)
  window.addEventListener("offline", listener)
  return () => {
    window.removeEventListener("online", listener)
    window.removeEventListener("offline", listener)
  }
}

/** Reactive online/offline status for browser UI. */
export const useOnline = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => isOnline(),
    () => true,
  )
