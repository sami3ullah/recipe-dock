/**
 * The 15 Cook Mode technique drawings (#27), in the fixed priority order
 * checked against a Step's words. `"pot"` (boil / simmer) is last and also
 * the fallback when nothing else matches.
 */
export const techniques = [
  "oven",
  "grill",
  "pan",
  "blend",
  "knife",
  "grate",
  "roll",
  "drain",
  "pour",
  "fridge",
  "wait",
  "bowl",
  "sprinkle",
  "plate",
  "pot",
] as const

export type Technique = (typeof techniques)[number]

/**
 * Word patterns in the fixed #27 priority order. Each pattern matches the
 * technique's words and natural English inflections on word boundaries so
 * unrelated words like "chard" or "cutlet" don't false-match.
 */
const patterns: ReadonlyArray<readonly [Technique, RegExp]> = [
  ["oven", /\b(bak(?:e|es|ed|ing)|roast(?:s|ed|ing)?|preheat(?:s|ed|ing)?|ovens?)\b/i],
  [
    "grill",
    /\b(grill(?:s|ed|ing)?|broil(?:s|ed|ing)?|toast(?:s|ed|ing)?|char(?:s|red|ring)?|barbecu(?:e|es|ed|ing)|tandoor)\b/i,
  ],
  [
    "pan",
    /\b(fr(?:y|ies|ied|ying)|saute(?:s|d|ed|ing)?|sear(?:s|ed|ing)?|brown(?:s|ed|ing)?|bhuna|tadka|temper(?:s|ed|ing)?)\b/i,
  ],
  [
    "blend",
    /\b(blend(?:s|ed|ing|er)?|puree(?:s|d|ing)?|grind(?:s|ing)?|food\s+processor|paste)\b/i,
  ],
  [
    "knife",
    /\b(chop(?:s|ped|ping)?|slic(?:e|es|ed|ing)|dic(?:e|es|ed|ing)|cut(?:s|ting)?|minc(?:e|es|ed|ing)|shred(?:s|ded|ding)?)\b/i,
  ],
  ["grate", /\b(grat(?:e|es|ed|ing)|peel(?:s|ed|ing)?|zest(?:s|ed|ing)?)\b/i],
  [
    "roll",
    /\b(knead(?:s|ed|ing)?|roll(?:s|ed|ing)?\s+out|dough|shap(?:e|es|ed|ing)|stretch(?:es|ed|ing)?)\b/i,
  ],
  [
    "drain",
    /\b(drain(?:s|ed|ing)?|strain(?:s|ed|ing)?|rins(?:e|es|ed|ing)|wash(?:es|ed|ing)?|soak(?:s|ed|ing)?)\b/i,
  ],
  ["pour", /\b(pour(?:s|ed|ing)?|add\s+the\s+(?:water|milk|stock|cream)|deglaz(?:e|es|ed|ing))\b/i],
  ["fridge", /\b(chill(?:s|ed|ing)?|refrigerat(?:e|es|ed|ing)|fridge|freez(?:e|es|ing)|frozen)\b/i],
  [
    "wait",
    /\b(rest(?:s|ed|ing)?|wait(?:s|ed|ing)?|marinat(?:e|es|ed|ing)|proof(?:s|ed|ing)?|ris(?:e|es|ing)|leav(?:e|es|ing)|cool(?:s|ed|ing)?)\b/i,
  ],
  [
    "bowl",
    /\b(mix(?:es|ed|ing)?|stir(?:s|red|ring)?|whisk(?:s|ed|ing)?|beat(?:s|ing|en)?|combin(?:e|es|ed|ing)|fold(?:s|ed|ing)?|coat(?:s|ed|ing)?)\b/i,
  ],
  [
    "sprinkle",
    /\b(sprinkl(?:e|es|ed|ing)|season(?:s|ed)?|garnish(?:es|ed|ing)?|top\s+with|scatter(?:s|ed|ing)?|spread(?:s|ing)?)\b/i,
  ],
  ["plate", /\b(serv(?:e|es|ed|ing)|plat(?:e|es|ed|ing)|enjoy(?:s|ed|ing)?)\b/i],
  [
    "pot",
    /\b(boil(?:s|ed|ing)?|simmer(?:s|ed|ing)?|poach(?:es|ed|ing)?|blanch(?:es|ed|ing)?|saucepan)\b/i,
  ],
]

/** Strips accents so words like "sauté" and "purée" match on word boundaries. */
const plainText = (text: string) => text.normalize("NFD").replaceAll(/[\u0300-\u036f]/g, "")

/**
 * Picks the Cook Mode technique drawing for a Step's text: the first of the
 * 15 techniques whose words appear in the Step, or `"pot"` (boil / simmer)
 * when nothing matches.
 */
export const chooseTechnique = (stepText: string): Technique => {
  const normalized = plainText(stepText)
  for (const [technique, pattern] of patterns) {
    if (pattern.test(normalized)) return technique
  }
  return "pot"
}
