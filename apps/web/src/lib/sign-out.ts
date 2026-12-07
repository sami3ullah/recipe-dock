import type { QueryClient } from "@tanstack/react-query"

import { api } from "./api.ts"
import { wipeDeviceData } from "./device-data.ts"

/**
 * Ends the Member's sessions on every device, wipes what this device holds
 * for them, then reloads the landing page so nothing stays in memory either.
 */
export const signOut = async (queryClient: QueryClient): Promise<void> => {
  await api.auth.signOut()
  queryClient.clear()
  await wipeDeviceData()
  window.location.assign("/")
}
