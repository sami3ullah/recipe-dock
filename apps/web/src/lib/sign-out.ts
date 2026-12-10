import type { QueryClient } from "@tanstack/react-query"

import { api } from "./api.ts"
import { wipeDeviceData } from "./device-data.ts"
import { resetServiceWorkerRegistration } from "./pwa.ts"

/**
 * Ends the Member's sessions on every device, wipes what this device holds
 * for them, then reloads the landing page so nothing stays in memory either.
 */
export const signOut = async (queryClient: QueryClient): Promise<void> => {
  try {
    await api.auth.signOut()
  } catch {
    // Offline or network error: still wipe this device completely.
  }
  queryClient.clear()
  resetServiceWorkerRegistration()
  await wipeDeviceData()
  window.location.assign("/")
}
