import { describe, expect, it } from "vitest"

import {
  decideInstallPrompt,
  INSTALL_PROMPT_COOLDOWN_MS,
  type InstallPromptInput,
  type InstallPromptScreen,
} from "../src/index.ts"

const DAY_MS = 86_400_000
const NOW = Date.UTC(2026, 5, 15, 12, 0, 0)

const eligible: InstallPromptInput = {
  daysSeen: 2,
  overviewOpened: true,
  dismissalCount: 0,
  lastDismissedAt: null,
  now: NOW,
  installed: false,
  platform: "chromium",
  screen: "my-recipes",
}

describe("decideInstallPrompt", () => {
  it("shows chromium-prompt on My Recipes after 2 separate days and an opened Recipe Overview", () => {
    expect(decideInstallPrompt(eligible)).toBe("chromium-prompt")
  })

  it("shows ios-instructions on My Recipes for iOS Safari when eligible", () => {
    expect(decideInstallPrompt({ ...eligible, platform: "ios-safari" })).toBe("ios-instructions")
  })

  it("hides when platform is unsupported", () => {
    expect(decideInstallPrompt({ ...eligible, platform: "unsupported" })).toBe("hidden")
  })

  it("hides when already installed", () => {
    expect(decideInstallPrompt({ ...eligible, installed: true })).toBe("hidden")
    expect(decideInstallPrompt({ ...eligible, installed: true, platform: "ios-safari" })).toBe(
      "hidden",
    )
  })

  it("hides on the first day (fewer than 2 separate days)", () => {
    expect(decideInstallPrompt({ ...eligible, daysSeen: 0 })).toBe("hidden")
    expect(decideInstallPrompt({ ...eligible, daysSeen: 1 })).toBe("hidden")
  })

  it("hides when no Recipe Overview has been opened yet", () => {
    expect(decideInstallPrompt({ ...eligible, overviewOpened: false })).toBe("hidden")
  })

  it.each<InstallPromptScreen>(["landing", "legal", "teaser", "cook", "editor", "other"])(
    "hides on excluded screen %s",
    (screen) => {
      expect(decideInstallPrompt({ ...eligible, screen })).toBe("hidden")
    },
  )

  it("hides for 30 days after the first dismissal, then shows again", () => {
    const justDismissed: InstallPromptInput = {
      ...eligible,
      dismissalCount: 1,
      lastDismissedAt: NOW,
    }
    expect(decideInstallPrompt(justDismissed)).toBe("hidden")
    expect(
      decideInstallPrompt({
        ...justDismissed,
        now: NOW + INSTALL_PROMPT_COOLDOWN_MS - 1,
      }),
    ).toBe("hidden")
    expect(
      decideInstallPrompt({
        ...justDismissed,
        now: NOW + INSTALL_PROMPT_COOLDOWN_MS,
      }),
    ).toBe("chromium-prompt")
    expect(
      decideInstallPrompt({
        ...justDismissed,
        platform: "ios-safari",
        now: NOW + 31 * DAY_MS,
      }),
    ).toBe("ios-instructions")
  })

  it("hides for good after the second dismissal", () => {
    expect(
      decideInstallPrompt({
        ...eligible,
        dismissalCount: 2,
        lastDismissedAt: NOW - 365 * DAY_MS,
      }),
    ).toBe("hidden")
  })

  it("shows on Settings whenever not installed and platform supports install, regardless of days or dismissals", () => {
    const firstVisitDismissed: InstallPromptInput = {
      daysSeen: 1,
      overviewOpened: false,
      dismissalCount: 2,
      lastDismissedAt: NOW,
      now: NOW,
      installed: false,
      platform: "chromium",
      screen: "settings",
    }
    expect(decideInstallPrompt(firstVisitDismissed)).toBe("chromium-prompt")
    expect(decideInstallPrompt({ ...firstVisitDismissed, platform: "ios-safari" })).toBe(
      "ios-instructions",
    )
    expect(decideInstallPrompt({ ...firstVisitDismissed, platform: "unsupported" })).toBe("hidden")
    expect(decideInstallPrompt({ ...firstVisitDismissed, installed: true })).toBe("hidden")
  })
})
