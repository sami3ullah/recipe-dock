import { registerSW } from "virtual:pwa-register"

let registered = false

/** Registers the Workbox service worker once for signed-in sessions. */
export const ensureServiceWorker = (): void => {
  if (registered || typeof window === "undefined" || !("serviceWorker" in navigator)) return
  registered = true
  registerSW({
    immediate: true,
    onRegisterError: () => {
      registered = false
    },
  })
}

export const resetServiceWorkerRegistration = (): void => {
  registered = false
}
