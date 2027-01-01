import { requireEffectAllConcurrency } from "./server-rules.mjs"
import {
  noGlobalKeyListener,
  noHandRolledAriaWidget,
  pureStateUpdater,
  srOnlyFileInputA11y,
} from "./web-rules.mjs"

export default {
  meta: {
    name: "recipe-dock",
  },
  rules: {
    "no-global-key-listener": noGlobalKeyListener,
    "no-hand-rolled-aria-widget": noHandRolledAriaWidget,
    "pure-state-updater": pureStateUpdater,
    "sr-only-file-input-a11y": srOnlyFileInputA11y,
    "require-effect-all-concurrency": requireEffectAllConcurrency,
  },
}
