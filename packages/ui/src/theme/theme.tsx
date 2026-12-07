import { createColorScheme, createLocalStorage } from "@ui-sdk/core"
import { Preferences, usePreference } from "@ui-sdk/react/preferences"
import type { ReactNode } from "react"

/**
 * Where the light or dark choice lives on this device. It is a device
 * setting, not a Member's data, so signing out keeps it.
 */
export const colorSchemeStorageKey = "rd-color-scheme"

export type ColorSchemeChoice = "system" | "light" | "dark"

/** Light, dark or following the device ("system", the default). Applied on `<html>`. */
const colorScheme = createColorScheme({
  storage: createLocalStorage(colorSchemeStorageKey),
  global: true,
})

/**
 * Wraps the whole document body. On the server it renders an inline script
 * that applies the saved choice to `<html data-color-scheme>` before the first
 * paint, so `<html>` needs `suppressHydrationWarning`.
 */
export const ThemeRoot = ({ children }: { readonly children: ReactNode }) => (
  <Preferences preferences={[colorScheme]}>{children}</Preferences>
)

/** The Member's choice and a way to change it. */
export const useColorScheme = (): {
  readonly choice: ColorSchemeChoice
  readonly setChoice: (choice: ColorSchemeChoice) => void
} => {
  const { value } = usePreference(colorScheme)
  return { choice: value, setChoice: (choice) => colorScheme.set(choice) }
}
