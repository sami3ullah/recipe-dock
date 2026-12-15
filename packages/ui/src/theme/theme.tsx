import { createColorScheme, createLocalStorage } from "@ui-sdk/core"
import { Preferences, usePreference } from "@ui-sdk/react/preferences"
import { useEffect, type ReactNode } from "react"

/**
 * Where the light or dark choice lives on this device. It is a device
 * setting, not a Member's data, so signing out keeps it.
 */
export const colorSchemeStorageKey = "rd-color-scheme"

export type ColorSchemeChoice = "system" | "light" | "dark"

const LIGHT_THEME_COLOR = "#FBF7F1"
const DARK_THEME_COLOR = "#17120F"
const OVERRIDE_META_ATTR = "data-rd-theme-color"

/** Light, dark or following the device ("system", the default). Applied on `<html>`. */
const colorScheme = createColorScheme({
  storage: createLocalStorage(colorSchemeStorageKey),
  global: true,
})

const applyThemeColorMeta = (resolved: "light" | "dark" | null) => {
  if (typeof document === "undefined") return
  const existing = document.querySelector<HTMLMetaElement>(`meta[${OVERRIDE_META_ATTR}]`)
  if (resolved === null) {
    existing?.remove()
    return
  }
  const color = resolved === "dark" ? DARK_THEME_COLOR : LIGHT_THEME_COLOR
  if (existing !== null) {
    existing.content = color
    return
  }
  const meta = document.createElement("meta")
  meta.name = "theme-color"
  meta.content = color
  meta.setAttribute(OVERRIDE_META_ATTR, "true")
  const firstThemeColor = document.head.querySelector('meta[name="theme-color"]')
  if (firstThemeColor !== null) {
    firstThemeColor.before(meta)
  } else {
    document.head.prepend(meta)
  }
}

/** Keeps the browser status bar color in sync with explicit light/dark choices. */
const ThemeColorSync = () => {
  const { value } = usePreference(colorScheme)
  useEffect(() => {
    applyThemeColorMeta(value === "system" ? null : value)
  }, [value])
  return null
}

/** Temporarily overrides the status bar `theme-color` (e.g., Cook Mode's own theme). */
export const useOverrideThemeColor = (scheme: "light" | "dark") => {
  const { value } = usePreference(colorScheme)
  useEffect(() => {
    applyThemeColorMeta(scheme)
    return () => {
      applyThemeColorMeta(value === "system" ? null : value)
    }
  }, [scheme, value])
}

/**
 * Wraps the whole document body. On the server it renders an inline script
 * that applies the saved choice to `<html data-color-scheme>` before the first
 * paint, so `<html>` needs `suppressHydrationWarning`.
 */
export const ThemeRoot = ({ children }: { readonly children: ReactNode }) => (
  <Preferences preferences={[colorScheme]}>
    <ThemeColorSync />
    {children}
  </Preferences>
)

/** The Member's choice and a way to change it. */
export const useColorScheme = (): {
  readonly choice: ColorSchemeChoice
  readonly setChoice: (choice: ColorSchemeChoice) => void
} => {
  const { value } = usePreference(colorScheme)
  return { choice: value, setChoice: (choice) => colorScheme.set(choice) }
}
