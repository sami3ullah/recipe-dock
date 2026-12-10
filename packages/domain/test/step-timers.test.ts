import { describe, expect, it } from "vitest"

import {
  activeStepTimers,
  detectStepTimers,
  formatCountdown,
  formatDuration,
  type DetectedTimer,
} from "../src/step-timers.ts"

describe("detectStepTimers", () => {
  it.each<{
    readonly label: string
    readonly text: string
    readonly expected: ReadonlyArray<DetectedTimer>
  }>([
    {
      label: "single minutes duration",
      text: "Simmer gently for 20 minutes until thickened.",
      expected: [{ index: 0, label: "20 min", lowSeconds: 1200, highSeconds: null }],
    },
    {
      label: "abbreviated min / mins",
      text: "Bake 15 min, then cool 5 mins.",
      expected: [
        { index: 0, label: "15 min", lowSeconds: 900, highSeconds: null },
        { index: 1, label: "5 min", lowSeconds: 300, highSeconds: null },
      ],
    },
    {
      label: "seconds",
      text: "Whisk briskly for 45 sec.",
      expected: [{ index: 0, label: "45 sec", lowSeconds: 45, highSeconds: null }],
    },
    {
      label: "vulgar fraction hours (1½ hours)",
      text: "Braise covered for 1½ hours.",
      expected: [{ index: 0, label: "1 hr 30 min", lowSeconds: 5400, highSeconds: null }],
    },
    {
      label: "decimal hours (1.5 hours)",
      text: "Roast for 1.5 hours.",
      expected: [{ index: 0, label: "1 hr 30 min", lowSeconds: 5400, highSeconds: null }],
    },
    {
      label: "mixed slash fraction (1 1/2 hrs)",
      text: "Simmer for 1 1/2 hrs.",
      expected: [{ index: 0, label: "1 hr 30 min", lowSeconds: 5400, highSeconds: null }],
    },
    {
      label: "compound hours and minutes (1 hr 15 min)",
      text: "Slow-roast for 1 hr 15 min.",
      expected: [{ index: 0, label: "1 hr 15 min", lowSeconds: 4500, highSeconds: null }],
    },
    {
      label: "compound with 'and' (2 hours and 30 minutes)",
      text: "Simmer for 2 hours and 30 minutes.",
      expected: [{ index: 0, label: "2 hr 30 min", lowSeconds: 9000, highSeconds: null }],
    },
    {
      label: "compound minutes and seconds (1 min 30 sec)",
      text: "Microwave for 1 min 30 sec.",
      expected: [{ index: 0, label: "1 min 30 sec", lowSeconds: 90, highSeconds: null }],
    },
    {
      label: "range with hyphen (10-15 minutes)",
      text: "Bake for 10-15 minutes until puffed.",
      expected: [{ index: 0, label: "10-15 min", lowSeconds: 600, highSeconds: 900 }],
    },
    {
      label: "range with en-dash (12–18 min)",
      text: "Roast 12–18 min.",
      expected: [{ index: 0, label: "12-18 min", lowSeconds: 720, highSeconds: 1080 }],
    },
    {
      label: "range with 'to' (10 to 15 minutes)",
      text: "Cook 10 to 15 minutes.",
      expected: [{ index: 0, label: "10-15 min", lowSeconds: 600, highSeconds: 900 }],
    },
    {
      label: "range in hours (1-2 hours)",
      text: "Let dough rise for 1-2 hours.",
      expected: [{ index: 0, label: "1-2 hr", lowSeconds: 3600, highSeconds: 7200 }],
    },
    {
      label: "range in seconds (30-45 sec)",
      text: "Toast spices for 30-45 sec.",
      expected: [{ index: 0, label: "30-45 sec", lowSeconds: 30, highSeconds: 45 }],
    },
    {
      label: "exactly 4 hours is allowed",
      text: "Braise for 4 hours.",
      expected: [{ index: 0, label: "4 hr", lowSeconds: 14400, highSeconds: null }],
    },
    {
      label: "range up to 4 hours is allowed",
      text: "Simmer 3-4 hours.",
      expected: [{ index: 0, label: "3-4 hr", lowSeconds: 10800, highSeconds: 14400 }],
    },
    {
      label: "ignores anything over 4 hours",
      text: "Marinate for 6 hours or slow-cook 4 hours 30 min or 5-6 hours or 250 minutes.",
      expected: [],
    },
    {
      label: "ignores vague times",
      text: "Marinate overnight, simmer for a few minutes, cook until golden.",
      expected: [],
    },
    {
      label: "ignores non-time numbers",
      text: "Heat oven to 200 C and chop 3 onions.",
      expected: [],
    },
    {
      label: "several durations in order including range and single",
      text: "Sear 2-3 min per side, then rest 10 minutes before slicing.",
      expected: [
        { index: 0, label: "2-3 min", lowSeconds: 120, highSeconds: 180 },
        { index: 1, label: "10 min", lowSeconds: 600, highSeconds: null },
      ],
    },
  ])("$label", ({ text, expected }) => {
    expect(detectStepTimers(text)).toEqual(expected)
  })
})

describe("activeStepTimers", () => {
  it("filters out durations switched off by the owner", () => {
    const text = "Serves 20 minutes from the station, then bake for 15 min."
    expect(activeStepTimers(text, [0])).toEqual([
      { index: 1, label: "15 min", lowSeconds: 900, highSeconds: null },
    ])
  })

  it("keeps all detected timers when disabledTimers is empty", () => {
    const text = "Bake 20 min, rest 10 min."
    expect(activeStepTimers(text, [])).toHaveLength(2)
  })
})

describe("formatDuration and formatCountdown", () => {
  it.each([
    [45, "45 sec"],
    [60, "1 min"],
    [90, "1 min 30 sec"],
    [1200, "20 min"],
    [3600, "1 hr"],
    [4500, "1 hr 15 min"],
    [14400, "4 hr"],
  ])("formatDuration(%i) -> %s", (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected)
  })

  it.each([
    [0, "0:00"],
    [59_000, "0:59"],
    [60_000, "1:00"],
    [1_231_000, "20:31"],
    [3_661_000, "1:01:01"],
  ])("formatCountdown(%i) -> %s", (ms, expected) => {
    expect(formatCountdown(ms)).toBe(expected)
  })
})
