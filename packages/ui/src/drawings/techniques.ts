/**
 * The 15 Cook Mode technique drawings (#27), in the order the drawing choice
 * checks them: the first whose words appear in a Step wins, and "pot"
 * (boil / simmer) is the fallback. Single-weight round line with a soft tint
 * fill; animated classes are styled in globals.css and stop under
 * `prefers-reduced-motion`. Static markup only, never user input.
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

export const techniqueNames: Readonly<Record<Technique, string>> = {
  oven: "Bake / roast",
  grill: "Grill / toast",
  pan: "Fry / brown",
  blend: "Blend / grind",
  knife: "Chop / slice",
  grate: "Grate / peel",
  roll: "Knead / roll",
  drain: "Drain / rinse",
  pour: "Pour",
  fridge: "Chill / freeze",
  wait: "Rest / marinate",
  bowl: "Mix / whisk",
  sprinkle: "Season / garnish",
  plate: "Serve",
  pot: "Boil / simmer",
}

export const techniqueSvg: Readonly<Record<Technique, string>> = {
  oven: '<rect class="b" x="42" y="26" width="116" height="104" rx="12"/><rect x="56" y="54" width="88" height="60" rx="8"/><rect class="ovglow fillw" x="58" y="56" width="84" height="56" rx="7"/><circle class="soft" cx="64" cy="40" r="4"/><circle class="soft" cx="80" cy="40" r="4"/><path class="soft" d="M120 40h24"/><path class="heat" d="M76 104c-5-6 5-10 0-18"/><path class="heat d2" d="M100 104c-5-6 5-10 0-18"/><path class="heat d3" d="M124 104c-5-6 5-10 0-18"/>',
  grill:
    '<rect class="b" x="34" y="58" width="132" height="44" rx="8"/><path d="M50 70h100M50 80h100M50 90h100"/><path class="soft" d="M62 102l-10 34M138 102l10 34"/><path class="fl" d="M84 136c-2-8 6-10 6-18 5 6 7 11 5 18"/><path class="fl d2" d="M98 136c-2-9 7-13 7-22 5 8 8 14 5 22"/><path class="fl d3" d="M114 136c-2-8 6-10 6-18 5 6 7 11 5 18"/><path class="steam" d="M82 46c-6-8 6-12 0-22"/><path class="steam d2" d="M118 46c-6-8 6-12 0-22"/>',
  pan: '<ellipse class="b" cx="88" cy="98" rx="58" ry="15"/><path d="M146 95l46-10"/><path class="soft" d="M30 98c0 16 26 26 58 26s58-10 58-26"/><ellipse class="soft" cx="72" cy="96" rx="12" ry="4"/><ellipse class="soft" cx="100" cy="99" rx="12" ry="4"/><ellipse class="soft" cx="88" cy="92" rx="10" ry="3"/><circle class="sizzle fillw" cx="66" cy="84" r="2.5" style="--sx:-8px"/><circle class="sizzle d2 fillw" cx="92" cy="80" r="2.5"/><circle class="sizzle d3 fillw" cx="112" cy="84" r="2.5" style="--sx:8px"/><path class="steam" d="M76 70c-6-8 6-12 0-22"/><path class="steam d2" d="M104 68c-6-8 6-12 0-22"/>',
  blend:
    '<g class="shake"><path class="b" d="M68 22h64l-9 76H77z"/><path class="soft" d="M66 22h68"/><rect class="b" x="70" y="98" width="60" height="32" rx="7"/><circle cx="100" cy="114" r="5"/><path class="swirl" d="M84 72c8 9 24 9 32 0M88 52c6 6 18 6 24 0"/></g>',
  knife:
    '<rect class="b" x="24" y="104" width="152" height="16" rx="7"/><g class="chop"><path class="b" d="M58 100l96-48h10v8l-102 44z"/><path d="M164 56l26-14"/></g><rect class="piece fillw soft" x="48" y="96" width="8" height="8" rx="2"/><rect class="piece d2 fillw soft" x="48" y="96" width="8" height="8" rx="2"/><rect class="piece d3 fillw soft" x="48" y="96" width="8" height="8" rx="2"/>',
  grate:
    '<path class="b" d="M74 26h44l14 104H60z"/><path d="M84 26c0-12 24-12 24 0"/><path class="soft" d="M79 48h6M92 48h6M105 48h6"/><path class="soft" d="M77 64h6M92 64h6M107 64h6"/><path class="soft" d="M75 80h6M92 80h6M109 80h6"/><path class="soft" d="M73 96h6M92 96h6M111 96h6"/><path class="soft" d="M71 112h6M92 112h6M113 112h6"/><rect class="rub b" x="132" y="64" width="34" height="24" rx="4"/><path class="piece fillw soft" d="M40 132c4-3 8-3 12 0"/><path class="piece d2" d="M150 132c4-3 8-3 12 0"/>',
  roll: '<path class="soft" d="M18 136h164"/><g class="spread"><path class="b" d="M30 116c0-5 31-8 70-8s70 3 70 8v6c0 5-31 8-70 8s-70-3-70-8z"/><path class="soft" d="M30 116c0 5 31 8 70 8s70-3 70-8"/></g><g class="roll"><rect class="b" x="62" y="90" width="76" height="18" rx="9"/><path d="M62 99H42M138 99h20"/><path class="grain soft" d="M70 99h60"/></g><circle class="sizzle fillw soft" cx="40" cy="108" r="2" style="--sx:-10px"/><circle class="sizzle d2 fillw soft" cx="160" cy="108" r="2" style="--sx:10px"/>',
  drain:
    '<path class="b" d="M44 54h112c0 34-24 54-56 54S44 88 44 54z"/><path d="M36 54h128"/><path d="M44 62c-12 0-12 12 0 12M156 62c12 0 12 12 0 12"/><circle class="fillw soft" cx="76" cy="72" r="2.6"/><circle class="fillw soft" cx="100" cy="74" r="2.6"/><circle class="fillw soft" cx="124" cy="72" r="2.6"/><circle class="fillw soft" cx="88" cy="88" r="2.6"/><circle class="fillw soft" cx="112" cy="88" r="2.6"/><circle class="fillw soft" cx="100" cy="100" r="2.6"/><circle class="drip fillw" cx="88" cy="114" r="2.6"/><circle class="drip d2 fillw" cx="100" cy="116" r="2.6"/><circle class="drip d3 fillw" cx="112" cy="114" r="2.6"/>',
  pour: '<g transform="rotate(34 66 56)"><path class="b" d="M44 26h44l-4 48a10 10 0 01-10 9H58a10 10 0 01-10-9z"/><path d="M88 36c12 0 12 22 0 22"/><path d="M44 26l-8-6"/></g><path class="stream" d="M72 82c4 12 8 22 26 34"/><path class="b" d="M70 112h100c0 18-22 30-50 30s-50-12-50-30z"/><path class="swirl soft" d="M96 120c10 4 28 4 40 0"/>',
  fridge:
    '<rect class="b" x="62" y="18" width="70" height="118" rx="10"/><path d="M62 58h70"/><path d="M74 32v14M74 70v22"/><g class="snow"><path d="M158 30v32M144 38l28 16M144 54l28-16"/><path class="soft" d="M152 32l6 5 6-5M152 60l6-5 6 5"/></g>',
  wait: '<g class="glass"><path d="M72 26h56M72 124h56"/><path class="b" d="M78 26c0 34 44 36 44 49s-44 15-44 49M122 26c0 34-44 36-44 49s44 15 44 49"/><path class="sand" d="M100 76v38"/><path class="soft fillw" d="M86 118c4-8 24-8 28 0z"/></g>',
  bowl: '<path class="b" d="M34 78h132c0 30-30 48-66 48S34 108 34 78z"/><path class="soft" d="M74 132h52"/><path class="swirl soft" d="M70 90c10 8 50 8 60 0M78 100c10 6 34 6 44 0"/><g class="whisk"><path d="M104 30l-8 50"/><path d="M96 80c-10-6-8-22 2-30M96 80c10-4 12-20 6-30M96 80c-4-8 0-22 6-28"/></g>',
  sprinkle:
    '<ellipse class="b" cx="100" cy="112" rx="72" ry="18"/><ellipse class="soft" cx="100" cy="112" rx="58" ry="12"/><circle class="drop fillw" cx="60" cy="104" r="2" style="animation-delay:0.00s"/><circle class="drop fillw" cx="78" cy="108" r="3" style="animation-delay:-0.21s"/><circle class="drop fillw" cx="92" cy="112" r="2" style="animation-delay:-0.42s"/><circle class="drop fillw" cx="108" cy="104" r="3" style="animation-delay:-0.63s"/><circle class="drop fillw" cx="122" cy="108" r="2" style="animation-delay:-0.84s"/><circle class="drop fillw" cx="140" cy="112" r="3" style="animation-delay:-1.05s"/><circle class="drop fillw" cx="70" cy="104" r="2" style="animation-delay:-1.26s"/><circle class="drop fillw" cx="130" cy="108" r="3" style="animation-delay:-1.47s"/>',
  plate:
    '<g class="bob"><ellipse class="b" cx="100" cy="112" rx="70" ry="18"/><ellipse class="soft" cx="100" cy="110" rx="48" ry="11"/><path class="b" d="M74 106c0-16 12-26 26-26s26 10 26 26"/></g><path class="soft" d="M20 96v34M14 96v12a6 6 0 0012 0V96M180 96v34M180 96c6 4 8 12 0 18"/><path class="steam" d="M90 70c-6-8 6-12 0-22"/><path class="steam d2" d="M110 70c-6-8 6-12 0-22"/><path class="twinkle" d="M150 50v12M144 56h12"/><path class="twinkle d2" d="M52 44v10M47 49h10"/>',
  pot: '<path class="b" d="M48 72h104v34a18 18 0 01-18 18H66a18 18 0 01-18-18z"/><path d="M40 72h120"/><path class="soft" d="M48 84H34M152 84h14"/><path class="steam" d="M80 60c-8-9 8-15 0-26"/><path class="steam d2" d="M100 58c-8-9 8-15 0-28"/><path class="steam d3" d="M120 60c-8-9 8-15 0-26"/><path class="fl" d="M86 140c-1-6 5-8 5-14 4 5 5 9 4 14"/><path class="fl d2" d="M98 140c-1-7 6-10 6-17 4 6 6 11 4 17"/><path class="fl d3" d="M112 140c-1-6 5-8 5-14 4 5 5 9 4 14"/>',
}
