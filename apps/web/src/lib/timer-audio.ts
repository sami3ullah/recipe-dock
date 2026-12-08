/**
 * Timer chime audio and vibration (#25, #26).
 *
 * Uses a synthesised marimba phrase (C-E-G-C), unlocked by the Start tap and
 * routed through `navigator.audioSession.type = "playback"` so it plays
 * through the iOS silent switch. Calls `navigator.vibrate` on Android.
 */

interface AudioSessionNavigator extends Navigator {
  audioSession?: { type: string }
}

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext
}

let audioCtx: AudioContext | null = null

const getAudioContext = (): AudioContext | null => {
  if (typeof window === "undefined") return null
  if (audioCtx !== null) return audioCtx
  const Ctor = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext
  if (Ctor === undefined) return null
  try {
    audioCtx = new Ctor()
    return audioCtx
  } catch {
    return null
  }
}

/**
 * Unlocks Web Audio on the user's Start tap and requests iOS "playback" audio
 * session so the Timer chime sounds even when the silent switch is on.
 */
export const unlockTimerAudio = (): void => {
  if (typeof navigator !== "undefined") {
    try {
      const nav = navigator as AudioSessionNavigator
      if (nav.audioSession !== undefined) {
        nav.audioSession.type = "playback"
      }
    } catch {
      // Ignore unsupported audioSession environments.
    }
  }
  const ctx = getAudioContext()
  if (ctx !== null) {
    try {
      void ctx.resume()
    } catch {
      // Ignore autoplay resume errors.
    }
  }
}

const playMarimbaNote = (ctx: AudioContext, freq: number, at: number): void => {
  const dur = 0.9
  const gain = 0.2
  const attack = 0.004
  const partials: ReadonlyArray<readonly [number, number]> = [
    [1, 1],
    [4, 0.12],
    [10, 0.02],
  ]

  const out = ctx.createGain()
  const lp = ctx.createBiquadFilter()
  lp.type = "lowpass"
  lp.frequency.value = 2600
  out.connect(lp).connect(ctx.destination)

  out.gain.setValueAtTime(0, at)
  out.gain.linearRampToValueAtTime(gain, at + attack)
  out.gain.exponentialRampToValueAtTime(0.0001, at + dur)

  for (const [mul, amp] of partials) {
    const osc = ctx.createOscillator()
    const partialGain = ctx.createGain()
    osc.type = "sine"
    osc.frequency.value = freq * mul
    partialGain.gain.value = amp
    osc.connect(partialGain).connect(out)
    osc.start(at)
    osc.stop(at + dur + 0.02)
  }
}

/** Plays one soft rising marimba phrase: C-E-G-C. */
export const playMarimbaPhrase = (): void => {
  const ctx = getAudioContext()
  if (ctx === null) return
  try {
    if (ctx.state === "suspended") void ctx.resume()
    const base = ctx.currentTime + 0.02
    const notes = [523.3, 659.3, 784, 1046.5]
    notes.forEach((freq, idx) => {
      playMarimbaNote(ctx, freq, base + idx * 0.17)
    })
  } catch {
    // Ignore audio synthesis errors in headless/restricted contexts.
  }
}

/** Gently vibrates on Android devices that support the Vibration API. */
export const vibrateTimer = (): void => {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return
  try {
    navigator.vibrate([200, 100, 200])
  } catch {
    // Ignore vibration errors.
  }
}

/**
 * Repeats the marimba phrase every 4 seconds up to 8 times (plus vibration on
 * Android), returning a stop function to cancel when dismissed.
 */
export const startTimerLoop = (): (() => void) => {
  let count = 0
  const maxRepeats = 8

  const ring = () => {
    count += 1
    playMarimbaPhrase()
    vibrateTimer()
  }

  ring()
  const id = setInterval(() => {
    if (count >= maxRepeats) {
      clearInterval(id)
      return
    }
    ring()
  }, 4000)

  return () => {
    clearInterval(id)
  }
}
