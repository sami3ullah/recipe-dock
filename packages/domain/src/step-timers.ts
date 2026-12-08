/**
 * Pure domain Timer detection from Step text (#25, #26).
 * Shared by the Recipe editor (chips under each Step) and Cook Mode.
 *
 * Effect-free so the browser can import it without the Schema runtime.
 */

export const MAX_TIMER_SECONDS = 4 * 3600 // 4 hours

export interface DetectedTimer {
  /** 0-based occurrence index within the Step text. */
  readonly index: number
  /** Compact display label, e.g. "20 min", "1 hr 15 min", "10-15 min", "45 sec". */
  readonly label: string
  /** Low end (or sole duration) in seconds. */
  readonly lowSeconds: number
  /** High end in seconds for a range ("10-15 min"), or null for a single duration. */
  readonly highSeconds: number | null
}

type TimeUnit = "hr" | "min" | "sec"

const vulgarFractions: Readonly<Record<string, number>> = {
  "½": 1 / 2,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
}

const VULGAR_CHARS = Object.keys(vulgarFractions).join("")
const NUM_PATTERN = `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?\\s*[${VULGAR_CHARS}]|[${VULGAR_CHARS}]|\\d+(?:\\.\\d+)?)`

const HR_UNIT = `(?:hours?|hrs?\\.?|h)`
const MIN_UNIT = `(?:minutes?|mins?\\.?|m)`
const SEC_UNIT = `(?:seconds?|secs?\\.?|s)`
const ANY_UNIT = `(?:${HR_UNIT}|${MIN_UNIT}|${SEC_UNIT})`

const parseNumber = (raw: string): number | null => {
  const s = raw.trim()
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s)
  if (mixed !== null) {
    const denom = Number(mixed[3])
    return denom === 0 ? null : Number(mixed[1]) + Number(mixed[2]) / denom
  }
  const slash = /^(\d+)\/(\d+)$/.exec(s)
  if (slash !== null) {
    const denom = Number(slash[2])
    return denom === 0 ? null : Number(slash[1]) / denom
  }
  const vulgarRe = new RegExp(`^(\\d+(?:\\.\\d+)?)?\\s*([${VULGAR_CHARS}])$`)
  const vulgar = vulgarRe.exec(s)
  if (vulgar !== null) {
    const whole = vulgar[1] === undefined ? 0 : Number(vulgar[1])
    const frac = vulgarFractions[vulgar[2] ?? ""] ?? 0
    return whole + frac
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

const classifyUnit = (raw: string): TimeUnit => {
  const lower = raw.toLowerCase().replace(/\.$/, "")
  if (lower.startsWith("h")) return "hr"
  if (lower.startsWith("m")) return "min"
  return "sec"
}

const unitSeconds = (unit: TimeUnit): number => {
  if (unit === "hr") return 3600
  if (unit === "min") return 60
  return 1
}

/** Formats a single duration in seconds, e.g. "45 sec", "20 min", "1 hr 15 min", "4 hr". */
export const formatDuration = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds))
  if (total < 60) return `${total} sec`
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const parts: Array<string> = []
  if (hrs > 0) parts.push(`${hrs} hr`)
  if (mins > 0) parts.push(`${mins} min`)
  if (secs > 0 && hrs === 0) parts.push(`${secs} sec`)
  return parts.join(" ")
}

const formatRangeLabel = (lowSec: number, highSec: number, unit: TimeUnit): string => {
  const div = unitSeconds(unit)
  const lo = Math.round((lowSec / div) * 10) / 10
  const hi = Math.round((highSec / div) * 10) / 10
  return `${lo}-${hi} ${unit}`
}

const padTwo = (n: number) => String(n).padStart(2, "0")

/** Formats a remaining countdown in ms as "M:SS" or "H:MM:SS". */
export const formatCountdown = (ms: number): string => {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const hrs = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  return hrs > 0 ? `${hrs}:${padTwo(mins)}:${padTwo(secs)}` : `${mins}:${padTwo(secs)}`
}

/**
 * Matches compound durations ("1 hr 15 min", "2 hours and 30 minutes", "1 min 30 sec"),
 * ranges ("10-15 minutes", "10 to 15 min", "1-2 hours"), or single durations ("20 min", "1½ hours").
 */
const TIMER_RE = new RegExp(
  `(?<![\\dA-Za-z])(?:` +
    // 1) Compound hr + min: e.g. "1 hr 15 min", "2 hours and 30 minutes"
    `(?<chVal>${NUM_PATTERN})\\s*${HR_UNIT}\\s*(?:and\\s+)?(?<cmVal>${NUM_PATTERN})\\s*${MIN_UNIT}` +
    `|` +
    // 2) Compound min + sec: e.g. "1 min 30 sec"
    `(?<cm2Val>${NUM_PATTERN})\\s*${MIN_UNIT}\\s*(?:and\\s+)?(?<csVal>${NUM_PATTERN})\\s*${SEC_UNIT}` +
    `|` +
    // 3) Range: e.g. "10-15 minutes", "12–18 min", "10 to 15 minutes"
    `(?<rLo>${NUM_PATTERN})\\s*(?:-|–|—|\\bto\\b)\\s*(?<rHi>${NUM_PATTERN})\\s*(?<rUnit>${ANY_UNIT})` +
    `|` +
    // 4) Single: e.g. "20 minutes", "1½ hours", "45 sec"
    `(?<sVal>${NUM_PATTERN})\\s*(?<sUnit>${ANY_UNIT})` +
    `)(?![A-Za-z])`,
  "giu",
)

/**
 * Detects concrete durations in a Step's text in order of appearance.
 * Ignores vague times ("overnight", "a few minutes", "until golden") and
 * anything over 4 hours.
 */
export const detectStepTimers = (text: string): ReadonlyArray<DetectedTimer> => {
  const results: Array<DetectedTimer> = []
  let index = 0

  for (const match of text.matchAll(TIMER_RE)) {
    const groups = match.groups
    if (groups === undefined) continue

    let lowSeconds = 0
    let highSeconds: number | null = null
    let label = ""

    if (groups.chVal !== undefined && groups.cmVal !== undefined) {
      const h = parseNumber(groups.chVal)
      const m = parseNumber(groups.cmVal)
      if (h === null || m === null) continue
      lowSeconds = Math.round(h * 3600 + m * 60)
      label = formatDuration(lowSeconds)
    } else if (groups.cm2Val !== undefined && groups.csVal !== undefined) {
      const m = parseNumber(groups.cm2Val)
      const s = parseNumber(groups.csVal)
      if (m === null || s === null) continue
      lowSeconds = Math.round(m * 60 + s)
      label = formatDuration(lowSeconds)
    } else if (groups.rLo !== undefined && groups.rHi !== undefined && groups.rUnit !== undefined) {
      const lo = parseNumber(groups.rLo)
      const hi = parseNumber(groups.rHi)
      if (lo === null || hi === null || hi <= lo) continue
      const unit = classifyUnit(groups.rUnit)
      const mul = unitSeconds(unit)
      lowSeconds = Math.round(lo * mul)
      highSeconds = Math.round(hi * mul)
      label = formatRangeLabel(lowSeconds, highSeconds, unit)
    } else if (groups.sVal !== undefined && groups.sUnit !== undefined) {
      const val = parseNumber(groups.sVal)
      if (val === null) continue
      const unit = classifyUnit(groups.sUnit)
      lowSeconds = Math.round(val * unitSeconds(unit))
      label = formatDuration(lowSeconds)
    } else {
      continue
    }

    if (lowSeconds <= 0) continue
    const ceiling = highSeconds ?? lowSeconds
    if (ceiling > MAX_TIMER_SECONDS) continue

    results.push({ index, label, lowSeconds, highSeconds })
    index += 1
  }

  return results
}

/** Detected Timers on a Step after excluding the indices the owner switched off. */
export const activeStepTimers = (
  text: string,
  disabledTimers: ReadonlyArray<number>,
): ReadonlyArray<DetectedTimer> => {
  const disabled = new Set(disabledTimers)
  return detectStepTimers(text).filter((timer) => !disabled.has(timer.index))
}
