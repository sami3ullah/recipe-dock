import { Drawing, type Technique } from "@recipe-dock/ui/components/drawing"

/**
 * The scrapbook's "screenshots", drawn in HTML and SVG so they follow light
 * and dark mode and stay sharp (#28). Illustrations only: hidden from screen
 * readers, since each stop's note already says what it shows.
 */

export const NotebookPage = () => (
  <div className="lp-paper" aria-hidden="true">
    <div className="text-[25px] font-bold">Nani's Karahi</div>
    <div>1 kg chicken</div>
    <div>4 tamatar, kaat lo</div>
    <div>
      <span className="rounded bg-[#e9dcc4] px-0.5">2 ch.</span> adrak lehsan
    </div>
    <div>bhuno jab tak tel...</div>
  </div>
)

export const DraftCard = () => (
  <div className="lp-card w-[236px]" aria-hidden="true">
    <span className="text-xs font-bold tracking-[0.08em] text-brand-text uppercase">Draft</span>
    <div className="mt-1.5 mb-1 font-serif text-[21px] leading-tight">Nani's Chicken Karahi</div>
    <div className="text-muted-foreground">4 servings · 1 h</div>
    <ul className="mt-2.5 grid gap-[7px]">
      <li className="lp-dot">1 kg chicken</li>
      <li className="lp-dot">4 tomatoes, chopped</li>
      <li className="lp-dot">
        <mark className="rounded-[3px] border-b-2 border-dotted border-primary bg-blush px-0.5 text-brand-text dark:bg-accent">
          2 tbsp
        </mark>{" "}
        ginger garlic paste
      </li>
    </ul>
    <div className="mt-3 text-[13px] font-semibold text-brand-text">✦ 3 spots to check</div>
  </div>
)

export const CookStep = () => (
  <div
    className="relative w-[250px] overflow-hidden rounded-[22px] border border-white/10 bg-[#17120f] px-4 pt-3.5 pb-4 text-[13px] text-[#fbf3ea] shadow-[0_16px_40px_#0004]"
    aria-hidden="true"
  >
    <div className="flex items-center justify-between font-semibold text-[#b3a393]">
      <span>✕</span>
      <span>Chicken Karahi</span>
      <span>3/7</span>
    </div>
    <div className="mt-2.5 mb-1 flex gap-1">
      {Array.from({ length: 7 }, (_, k) => (
        <i
          key={k}
          className={`h-[3px] flex-1 rounded-sm ${k < 3 ? "bg-[#ee9152]" : "bg-white/15"}`}
        />
      ))}
    </div>
    <Drawing technique="pan" className="my-2 h-[120px] w-full text-[#e8833a]" />
    <div className="text-xs font-bold tracking-[0.06em] text-[#ee9152] uppercase">Step 3</div>
    <div className="mt-1 mb-3 min-h-[78px] font-serif text-[21px] leading-tight">
      Fry the onions until deep golden, stirring so they don't catch.
    </div>
    <div className="border-t border-white/10 pt-2.5 text-[#b3a393]">
      Then
      <b className="block truncate font-semibold text-[#fbf3ea]/70">
        Add the tomatoes and cook until soft.
      </b>
    </div>
  </div>
)

const groupRecipes: ReadonlyArray<readonly [Technique, string, string]> = [
  ["pan", "Nani's Chicken Karahi", "from Nani · 1 h"],
  ["roll", "Aloo paratha", "from Zainab · 30 min"],
  ["pot", "Eid sheer khurma", "from Nani · 1-2 h"],
]

const faces = [
  ["N", "#c2491d"],
  ["Z", "#7a8b5c"],
  ["A", "#3f6e8c"],
  ["+3", "#8c5a7a"],
] as const

export const GroupPage = () => (
  <div className="lp-card w-[256px]" aria-hidden="true">
    <div className="flex items-center justify-between">
      <div>
        <div className="font-serif text-xl leading-tight">The Ahmed family</div>
        <div className="text-muted-foreground">6 members</div>
      </div>
      <div className="flex">
        {faces.map(([letter, colour]) => (
          <i
            key={letter}
            className="-ml-2 grid size-[26px] place-items-center rounded-full border-2 border-card text-[11px] font-bold text-white not-italic"
            style={{ background: colour }}
          >
            {letter}
          </i>
        ))}
      </div>
    </div>
    <div className="mt-2.5">
      {groupRecipes.map(([technique, title, by], i) => (
        <div
          key={title}
          className={`flex items-center gap-2.5 py-[9px] ${i > 0 ? "border-t" : ""}`}
        >
          <div className="grid size-[46px] shrink-0 place-items-center rounded-xl bg-blush text-draw dark:bg-accent">
            <Drawing technique={technique} still className="h-[30px] w-10 [--d-w:5]" />
          </div>
          <div>
            <b className="block text-sm font-semibold">{title}</b>
            <span className="text-muted-foreground">{by}</span>
          </div>
        </div>
      ))}
    </div>
  </div>
)
