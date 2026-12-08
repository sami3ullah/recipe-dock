import {
  decideInstallPrompt,
  type InstallPlatform,
  type InstallPromptDecision,
  type InstallPromptScreen,
} from "@recipe-dock/domain"
import { useSyncExternalStore } from "react"

const INSTALL_STATE_KEY = "rd-install-prompt-v1"

interface BeforeInstallPromptEvent extends Event {
  readonly prompt: () => Promise<void>
  readonly userChoice: Promise<{ readonly outcome: "accepted" | "dismissed" }>
}

interface StoredInstallState {
  readonly days: ReadonlyArray<string>
  readonly overviewOpened: boolean
  readonly dismissalCount: number
  readonly lastDismissedAt: number | null
}

interface InstallSnapshot {
  readonly state: StoredInstallState
  readonly now: number
  readonly installed: boolean
  readonly platform: InstallPlatform
}

const emptyState: StoredInstallState = {
  days: [],
  overviewOpened: false,
  dismissalCount: 0,
  lastDismissedAt: null,
}

const serverSnapshot: InstallSnapshot = {
  state: emptyState,
  now: 0,
  installed: false,
  platform: "unsupported",
}

const isBeforeInstallPromptEvent = (event: Event): event is BeforeInstallPromptEvent =>
  "prompt" in event &&
  typeof event.prompt === "function" &&
  "userChoice" in event &&
  typeof event.userChoice === "object"

const localDayKey = (date = new Date()): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

const readState = (): StoredInstallState => {
  if (typeof window === "undefined") return emptyState
  try {
    const raw = window.localStorage.getItem(INSTALL_STATE_KEY)
    if (raw === null) return emptyState
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) return emptyState
    const days =
      "days" in parsed && Array.isArray(parsed.days)
        ? parsed.days.filter((d): d is string => typeof d === "string")
        : []
    const overviewOpened = "overviewOpened" in parsed && parsed.overviewOpened === true
    const dismissalCount =
      "dismissalCount" in parsed &&
      typeof parsed.dismissalCount === "number" &&
      Number.isFinite(parsed.dismissalCount)
        ? parsed.dismissalCount
        : 0
    const lastDismissedAt =
      "lastDismissedAt" in parsed &&
      typeof parsed.lastDismissedAt === "number" &&
      Number.isFinite(parsed.lastDismissedAt)
        ? parsed.lastDismissedAt
        : null
    return { days, overviewOpened, dismissalCount, lastDismissedAt }
  } catch {
    return emptyState
  }
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let installedInSession = false
let listenersAttached = false
const subscribers = new Set<() => void>()

const isStandalone = (): boolean => {
  if (typeof window === "undefined") return false
  if (installedInSession) return true
  if (window.matchMedia?.("(display-mode: standalone)").matches) return true
  return "standalone" in window.navigator && window.navigator.standalone === true
}

const isIosSafari = (): boolean => {
  if (typeof navigator === "undefined") return false
  const ua = navigator.userAgent
  const isIosDevice =
    /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  if (!isIosDevice) return false
  // Exclude non-Safari iOS browsers and in-app webviews that cannot add to Home Screen.
  if (
    /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|FBAN|FBAV|Instagram|Line\/|MicroMessenger/.test(ua)
  ) {
    return false
  }
  return /Safari/.test(ua)
}

const detectPlatform = (): InstallPlatform => {
  if (deferredPrompt !== null) return "chromium"
  if (isIosSafari()) return "ios-safari"
  return "unsupported"
}

const buildSnapshot = (): InstallSnapshot => ({
  state: readState(),
  now: Date.now(),
  installed: isStandalone(),
  platform: detectPlatform(),
})

let currentSnapshot: InstallSnapshot | null = null

const getClientSnapshot = (): InstallSnapshot => {
  if (currentSnapshot === null) {
    currentSnapshot = buildSnapshot()
  }
  return currentSnapshot
}

const emit = (): void => {
  currentSnapshot = buildSnapshot()
  for (const listener of subscribers) listener()
}

const writeState = (next: StoredInstallState): void => {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(INSTALL_STATE_KEY, JSON.stringify(next))
  } catch {
    // Storage unavailable.
  }
  emit()
}

/** Captures Chromium's `beforeinstallprompt` and `appinstalled` events once per window. */
export const attachInstallPromptListeners = (): void => {
  if (listenersAttached || typeof window === "undefined") return
  listenersAttached = true

  window.addEventListener("beforeinstallprompt", (event) => {
    if (!isBeforeInstallPromptEvent(event)) return
    event.preventDefault()
    deferredPrompt = event
    emit()
  })

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null
    installedInSession = true
    emit()
  })

  const media = window.matchMedia?.("(display-mode: standalone)")
  media?.addEventListener?.("change", () => emit())
}

/** Records today's local calendar date as a day the Member used Recipe Dock. */
export const recordInstallDaySeen = (): void => {
  if (typeof window === "undefined") return
  const state = readState()
  const today = localDayKey()
  if (state.days.includes(today)) return
  writeState({ ...state, days: [...state.days, today] })
}

/** Records that the Member has opened at least one Recipe Overview. */
export const recordInstallOverviewOpened = (): void => {
  if (typeof window === "undefined") return
  const state = readState()
  if (state.overviewOpened) return
  writeState({ ...state, overviewOpened: true })
}

/** Records a "Not now" dismissal on the My Recipes install card. */
export const dismissInstallPrompt = (): void => {
  if (typeof window === "undefined") return
  const state = readState()
  writeState({
    ...state,
    dismissalCount: state.dismissalCount + 1,
    lastDismissedAt: Date.now(),
  })
}

/** Opens Chromium's native install dialog when available. */
export const triggerChromiumInstall = async (): Promise<void> => {
  const promptEvent = deferredPrompt
  if (promptEvent === null) return
  deferredPrompt = null
  emit()
  await promptEvent.prompt()
  const choice = await promptEvent.userChoice
  if (choice.outcome === "accepted") {
    installedInSession = true
    emit()
  }
}

const subscribe = (listener: () => void) => {
  subscribers.add(listener)
  return () => subscribers.delete(listener)
}

/** Reactive install prompt decision for `screen`, driven by the pure domain rule. */
export const useInstallPrompt = (
  screen: InstallPromptScreen,
): {
  readonly decision: InstallPromptDecision
  readonly dismiss: () => void
  readonly promptChromium: () => Promise<void>
} => {
  const snapshot = useSyncExternalStore(subscribe, getClientSnapshot, () => serverSnapshot)

  const decision = decideInstallPrompt({
    daysSeen: snapshot.state.days.length,
    overviewOpened: snapshot.state.overviewOpened,
    dismissalCount: snapshot.state.dismissalCount,
    lastDismissedAt: snapshot.state.lastDismissedAt,
    now: snapshot.now,
    installed: snapshot.installed,
    platform: snapshot.platform,
    screen,
  })

  return {
    decision,
    dismiss: dismissInstallPrompt,
    promptChromium: triggerChromiumInstall,
  }
}
