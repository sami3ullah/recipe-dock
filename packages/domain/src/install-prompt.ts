/**
 * Pure decision logic for the "Add to home screen" install prompt (#47, spec #32).
 *
 * - Never shown when already installed or on an unsupported browser.
 * - On Settings: always shown when not installed and platform supports install.
 * - On My Recipes: shown after 2 separate days AND at least one opened Recipe
 *   Overview. "Not now" hides it for 30 days; the second dismissal hides it for
 *   good.
 * - Never shown on any other screen (landing, legal, teaser, Cook Mode, editor).
 */

export const INSTALL_PROMPT_MIN_DAYS = 2
export const INSTALL_PROMPT_COOLDOWN_DAYS = 30
export const INSTALL_PROMPT_COOLDOWN_MS = INSTALL_PROMPT_COOLDOWN_DAYS * 86_400_000
export const INSTALL_PROMPT_MAX_DISMISSALS = 2

export type InstallPlatform = "chromium" | "ios-safari" | "unsupported"

export type InstallPromptScreen =
  | "my-recipes"
  | "settings"
  | "landing"
  | "legal"
  | "teaser"
  | "cook"
  | "editor"
  | "other"

export type InstallPromptDecision = "hidden" | "chromium-prompt" | "ios-instructions"

export interface InstallPromptInput {
  /** Distinct local calendar days the Member has used the app. */
  readonly daysSeen: number
  /** Whether the Member has opened at least one Recipe Overview. */
  readonly overviewOpened: boolean
  /** How many times the Member tapped "Not now". */
  readonly dismissalCount: number
  /** Epoch ms of the last "Not now" dismissal, or null if never dismissed. */
  readonly lastDismissedAt: number | null
  /** Current time in epoch ms. */
  readonly now: number
  /** Whether the app is already running as an installed PWA. */
  readonly installed: boolean
  /** Browser install capability right now. */
  readonly platform: InstallPlatform
  /** Current screen. */
  readonly screen: InstallPromptScreen
}

const platformDecision = (platform: "chromium" | "ios-safari"): InstallPromptDecision =>
  platform === "chromium" ? "chromium-prompt" : "ios-instructions"

export const decideInstallPrompt = (input: InstallPromptInput): InstallPromptDecision => {
  if (input.installed || input.platform === "unsupported") return "hidden"

  if (input.screen === "settings") {
    return platformDecision(input.platform)
  }

  if (input.screen !== "my-recipes") return "hidden"
  if (input.daysSeen < INSTALL_PROMPT_MIN_DAYS) return "hidden"
  if (!input.overviewOpened) return "hidden"
  if (input.dismissalCount >= INSTALL_PROMPT_MAX_DISMISSALS) return "hidden"

  if (
    input.dismissalCount > 0 &&
    input.lastDismissedAt !== null &&
    input.now - input.lastDismissedAt < INSTALL_PROMPT_COOLDOWN_MS
  ) {
    return "hidden"
  }

  return platformDecision(input.platform)
}
