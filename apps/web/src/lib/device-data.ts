import { colorSchemeStorageKey } from "@recipe-dock/ui/theme"

/**
 * Wipes everything this device holds for the signed-in Member, so the next
 * person on a shared device sees nothing of theirs: local and session
 * storage, Cache Storage (offline copies, cached assets) and IndexedDB.
 *
 * The light or dark choice stays: it belongs to the device, not the Member.
 * Every new kind of device-held data must be stored somewhere this reaches.
 */
export const wipeDeviceData = async (): Promise<void> => {
  const theme = localStorage.getItem(colorSchemeStorageKey)
  localStorage.clear()
  if (theme !== null) localStorage.setItem(colorSchemeStorageKey, theme)
  sessionStorage.clear()

  if ("caches" in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map((key) => caches.delete(key)))
  }

  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(registrations.map((registration) => registration.unregister()))
  }

  if ("indexedDB" in window && typeof indexedDB.databases === "function") {
    const databases = await indexedDB.databases()
    await Promise.all(
      databases.flatMap(({ name }) =>
        name === undefined
          ? []
          : [
              new Promise<void>((resolve) => {
                const request = indexedDB.deleteDatabase(name)
                for (const event of ["success", "error", "blocked"]) {
                  request.addEventListener(event, () => resolve())
                }
              }),
            ],
      ),
    )
  }
}
