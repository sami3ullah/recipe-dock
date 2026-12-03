# Hands-free and keep-awake features for Cook Mode in a PWA

Research for [#6](https://github.com/sami3ullah/recipe-dock/issues/6). Checked 2026-12-03.

Question: which hands-free and keep-awake features can Recipe Dock rely on for Cook Mode across iOS Safari, Android Chrome and desktop browsers in late 2026?

Support versions below come from MDN's browser-compat-data (`mdn/browser-compat-data`, main branch as of 2026-12-03) unless another source is cited.

## Summary

| Capability | iOS Safari (tab) | iOS Home Screen web app | Android Chrome | Desktop Chrome/Edge | Desktop Firefox | Desktop Safari |
|---|---|---|---|---|---|---|
| Screen Wake Lock | 16.4+ | 18.4+ | 84+ | 84+ | 126+ | 16.4+ |
| Speech recognition | prefixed, server or Apple dictation | **not available** | server-based, `continuous` ignored | 139+ unprefixed; on-device opt-in | 160+ on-device only | prefixed |
| Speech synthesis (read Steps aloud) | 7+ | yes | 33+ | 33+ | 49+ | 7+ |
| Media Session (headset/Bluetooth buttons) | 15+ | 15+ | 57+ | 73+ | 82+ | 15+ |
| Proximity sensor | no | no | no | no | no | no |

Recommendation: rely on Screen Wake Lock everywhere, make touch the primary input with very large tap zones and swipe, support keyboard keys (which also covers cheap Bluetooth page-turner pedals), and offer read-aloud via speech synthesis. Treat voice commands as an opt-in progressive enhancement, not a v1 promise: they do not work at all in an installed iOS PWA, and on Android Chrome they are server-based and do not listen continuously. Server-side transcription on Workers AI is technically possible but the free plan budget only covers a handful of always-listening sessions per day across all Members.

## 1. Screen Wake Lock

- `navigator.wakeLock.request("screen")` keeps the screen from dimming or locking. Secure context (HTTPS) only. Controlled by the `screen-wake-lock` Permissions Policy (default `self`); no user prompt in practice. [MDN Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API), last modified 2026-11-12.
- MDN marks it "Baseline 2025 - Newly available" (all major engines since March 2025). Same source.
- Versions: Chrome 84, Firefox 126, Safari 16.4, iOS Safari 16.4 (tabs). On iOS 16.4 to 18.3 it "does not work in standalone Home Screen Web Apps" (WebKit bug 254545); fixed in iOS 18.4. [BCD `api/WakeLock.json`](https://github.com/mdn/browser-compat-data/blob/main/api/WakeLock.json).
- WebKit's Safari 18.4 notes: "Screen Wake Lock API now also works in Home Screen Web Apps on iOS and iPadOS 18.4", with recipe apps named as the example use case. [WebKit Features in Safari 18.4](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/).
- Behaviour to design for (MDN):
  - The request can be rejected because of system state (power save mode, low battery) or because the document is not active or visible.
  - The lock is released automatically when the page is hidden (tab switch, app switch). The app must re-request it on `visibilitychange` when the page becomes visible again.
  - A released sentinel cannot be reused; listen for `release` to update the UI. MDN recommends showing whether the lock is on and offering a way to turn it off.
- Battery: keeping the screen on is the main battery cost of Cook Mode. Scope the lock to Cook Mode only and release it on exit.

Verdict: reliable on every target, including installed iOS PWAs on 18.4+.

## 2. Speech recognition (Web Speech API `SpeechRecognition`)

MDN status: "Limited availability", not Baseline. [MDN SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition), last modified 2026-11-16.

### Support by platform

- **Chrome/Edge desktop**: prefixed since 33, unprefixed since 139. By default audio goes to a server; MDN says server-based recognition "won't work offline". Chrome's own guide asks for the microphone once on HTTPS and points to Chrome's privacy policy for data handling. [Chrome blog: Web Speech API](https://developer.chrome.com/blog/voice-driven-web-apps-introduction-to-the-web-speech-api).
- **Chrome desktop on-device**: `processLocally = true`, `SpeechRecognition.available()` and `install()` since Chrome 139. Needs a one-time language pack download per language (about 60 MB on Windows, Mac and Linux), after which it works offline. Desktop only. [blink-dev Intent to Ship: On-device Web Speech API](https://groups.google.com/a/chromium.org/g/blink-dev/c/VNOok2dbmHM) (2025-01-07); [MDN Using the Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API). Chrome 150 adds a `quality` hint (`command`, `dictation`, `conversation`); short commands are the most widely supported. [blink-dev Intent to Ship: On-Device Recognition Quality](https://groups.google.com/a/chromium.org/g/blink-dev/c/P8P-x7AnC6I) (2026-05-06).
- **Android Chrome**: supported but server-based only (`processLocally`, `available()`, `install()` are not supported on Android). `continuous`: "The property can be set, but has no effect", so recognition stops after each utterance and the app must restart it. BCD; the Chrome 150 intent confirms "Android and ChromeOS do not currently support on-device Web Speech".
- **Firefox desktop 160** (released 2026-11-10): `SpeechRecognition` shipped, on-device only, about 40 languages. Not on Firefox for Android. [Firefox 160 release notes for developers](https://developer.mozilla.org/en-US/Firefox/Releases/160); BCD.
- **Safari macOS and iOS**: `webkitSpeechRecognition` only (since 14.1 / iOS 14.5); `continuous` fully works since 17. No `processLocally`. Requires Siri or Dictation to be enabled in system settings. WebKit has "no signal" on on-device Web Speech and "Apple doesn't currently have anyone actively working on the Web Speech API" (quoted in the Chrome 150 intent above).
- **iOS Home Screen web apps (installed PWA)**: not available. WebKit: "SpeechRecognition API is not available in SafariViewController and web apps added to Home Screen for now". The bug was closed RESOLVED LATER, last touched 2025-03-01, with no fix. [WebKit bug 225298](https://bugs.webkit.org/show_bug.cgi?id=225298). A 2024 Apple Developer Forums report matches: it works in Safari, fails once added to the Home Screen. [Apple forums thread 748048](https://developer.apple.com/forums/thread/748048). All iOS browsers use WebKit, so Chrome on iOS behaves like Safari.

### Continuous listening for "next" / "back"

- `continuous` defaults to `false`. Where it works (desktop Chrome, Firefox, Safari 17+), a single session can keep listening; elsewhere the app must restart recognition after every result or `end` event.
- `phrases` (contextual biasing, Chrome 142 desktop) can boost words like "next", "back", "repeat". Firefox accepts it but ignores it; Safari and Android do not support it. BCD.
- Screen sleep: recognition belongs to a visible page. If the screen locks or the page is hidden, expect listening to stop (unverified against a spec statement; it follows from the Wake Lock and visibility rules above). In practice Wake Lock is a prerequisite for any voice mode.
- Permissions: the microphone prompt appears on first use. On Chrome HTTPS it is remembered; on iOS there is a microphone prompt and a speech recognition prompt, and Siri/Dictation must be on.

### Privacy

- Default server recognition in Chrome sends audio to Google; Chrome's docs defer to its privacy policy and do not state retention. [Chromium forum: server-side data privacy](https://groups.google.com/a/chromium.org/g/chromium-html5/c/EJl8kE52MyI).
- Always-on listening for a 30 to 60 minute cook means streaming kitchen audio to a third party for the whole session on Android and iOS Safari. That should be an explicit, opt-in choice by the Member.
- On-device recognition (Chrome desktop, Firefox desktop) keeps audio local, but desktop is the least likely place a Member cooks.

Verdict: not reliable for v1. It fails exactly where Recipe Dock's top-priority UX lives (an installed PWA on a phone in the kitchen): absent on iOS Home Screen web apps, and server-only and non-continuous on Android Chrome.

## 3. Speech synthesis (reading Steps aloud)

- `speechSynthesis.speak()` with `SpeechSynthesisUtterance`: Chrome 33, Edge 14, Firefox 49 (Android 62), Safari 7 (iOS too). Not in Android WebView, which does not matter for a browser PWA. [BCD `api/SpeechSynthesis.json`](https://github.com/mdn/browser-compat-data/blob/main/api/SpeechSynthesis.json).
- Voices load asynchronously in some browsers (Chrome); use `getVoices()` and also handle `voiceschanged`. [MDN Using the Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API).
- Needs a user gesture before the first utterance: Chrome removed `speak()` without user activation ([blink-dev intent](https://groups.google.com/a/chromium.org/g/blink-dev/c/WsnBm53M4Pc)), and iOS requires a gesture before speech can start ([WebKit bug 223473](https://bugs.webkit.org/show_bug.cgi?id=223473)). Start read-aloud from a tap (for example a "Read Steps aloud" toggle when entering Cook Mode).
- iOS quirks to test: aggressive ducking of other audio ([WebKit bug 278598](https://bugs.webkit.org/show_bug.cgi?id=278598)) and missing start/end events after `cancel()` ([WebKit bug 238189](https://bugs.webkit.org/show_bug.cgi?id=238189)).
- Voices are local OS voices on most platforms, so no audio leaves the device for synthesis in the common case (voice-dependent; some Chrome voices are network voices).

Verdict: reliable enough for an opt-in "read this Step aloud" feature on all targets.

## 4. Server-side transcription (Workers AI)

Pricing from [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) (fetched 2026-12-03): 10,000 Neurons per day free, reset at 00:00 UTC; beyond that $0.011 per 1,000 Neurons on Workers Paid.

| Model | Price per audio minute | Neurons per minute | Free minutes per day (whole app) |
|---|---|---|---|
| `@cf/openai/whisper` | $0.0005 | 41.14 | about 243 |
| `@cf/openai/whisper-large-v3-turbo` | $0.0005 | 46.63 | about 214 |
| `@cf/deepgram/nova-3` (WebSocket streaming) | $0.0092 | 836.36 | about 12 |
| `@cf/deepgram/flux` (WebSocket streaming) | $0.0077 | 700.00 | about 14 |

Implications:

- Whisper is request/response, not streaming. Hands-free commands would need `getUserMedia` plus client-side voice activity detection to cut short clips and upload them, adding round-trip latency to every "next".
- Always-on listening for a 30 minute session is about 1,234 Neurons with Whisper, so the free plan covers about 8 such sessions per day across all Members, and the same 10,000 Neurons also fund Photo Import. With only short command clips uploaded (VAD-gated) the cost drops a lot, but the budget is still shared.
- Privacy: kitchen audio leaves the device to Cloudflare. Same opt-in requirement as server-based Web Speech.
- It does sidestep the iOS Home Screen gap, since `getUserMedia` is a different API from `SpeechRecognition`. This is the only route to voice in an installed iOS PWA; it was not tested here.

Verdict: possible later as a paid-plan or opt-in feature; not worth building into v1 on the free plan.

## 5. Non-voice hands-free options

- **Large tap zones and swipe**: works everywhere, no permissions, no battery cost. With messy hands, a whole-screen half (left = back, right = next) or knuckle-friendly targets matter more than any API. Recommended as the primary Cook Mode input.
- **Keyboard keys**: plain `keydown` handling (arrow keys, Page Up/Down, Space) works in every browser. Bluetooth page-turner pedals and remotes typically present as keyboards sending these keys, so this gives a cheap, permission-free foot-pedal option. (General hardware behaviour, not verified per device.)
- **Media Session (Bluetooth/headset buttons)**: `navigator.mediaSession.setActionHandler("nexttrack" | "previoustrack" | ...)` is supported in Chrome 73 (Android 57), Firefox 82 (Android exposes the API but no UI), Safari 15. BCD; [MDN Media Session API](https://developer.mozilla.org/en-US/docs/Web/API/Media_Session_API). The spec leaves choosing the "active media session" to the user agent and recommends basing it on audio focus, that is, the page playing audio. [Media Session spec section 4.2](https://w3c.github.io/mediasession/). In practice headset buttons only reach the page while it is playing media, which would mean playing an audio element (for example a silent loop) just to receive buttons. Fragile; not recommended for v1.
- **Proximity sensor**: `ProximitySensor` is not shipped in any browser (no entry in MDN browser-compat-data). Not an option.
- **Camera gestures**: possible with `getUserMedia` and an in-browser hand-tracking model, but it keeps the camera and GPU busy for the whole cook (battery and heat), needs a camera permission, and needs the phone propped facing the cook. Not researched in depth; not recommended for v1.

## 6. Battery and privacy summary

- Wake Lock: the screen stays on for the session; the OS may refuse or drop the lock in power save mode. No permission prompt, no data leaves the device.
- Speech synthesis: low cost, local voices on most platforms.
- Speech recognition / server transcription: microphone always on, plus network audio upload on Android Chrome, iOS Safari and Workers AI. Needs explicit opt-in, a visible "listening" indicator and an easy off switch.
- Camera gestures: highest battery cost and the most sensitive permission.

## Open points

- Whether Apple will ever enable `SpeechRecognition` in Home Screen web apps: no public signal as of 2026-12-03.
- Exact behaviour of `SpeechRecognition` when the page is hidden on each engine was not verified against the spec; test in the Cook Mode prototype if voice stays in scope.
