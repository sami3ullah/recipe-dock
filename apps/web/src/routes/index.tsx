import { Drawing } from "@recipe-dock/ui/components/drawing"
import { Logo } from "@recipe-dock/ui/components/logo"
import { landingFontPreloads } from "@recipe-dock/ui/fonts"
import { createFileRoute } from "@tanstack/react-router"
import type { ReactNode } from "react"

import { ContinueWithGoogle } from "../components/continue-with-google.tsx"
import { Doodles } from "../components/landing/doodles.tsx"
import {
  CookStep,
  DraftCard,
  GroupPage,
  NotebookPage,
} from "../components/landing/drawn-screens.tsx"
import { SiteFooter } from "../components/site-footer.tsx"
import { landingPageHeaders } from "../lib/cache-headers.ts"

const Arrow = ({ dir }: { readonly dir: "down" | "right" | "turn" | "left" }) => (
  <svg
    className="lp-arrow"
    data-dir={dir}
    viewBox="0 0 60 56"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {dir === "right" ? (
      <>
        <path d="M6 30c14-12 32-14 46-4" />
        <path d="M42 18l10 8-12 5" />
      </>
    ) : dir === "left" ? (
      <>
        <path d="M54 30c-14-12-32-14-46-4" />
        <path d="M18 18L8 26l12 5" />
      </>
    ) : (
      <>
        <path d="M26 4c-10 16-8 34 4 46" />
        <path d="M20 42l10 8 6-12" />
      </>
    )}
  </svg>
)

const Stop = ({
  when,
  note,
  children,
}: {
  readonly when: string
  readonly note: string
  readonly children: ReactNode
}) => (
  <div className="lp-stop">
    <p className="text-center font-hand text-[30px] leading-[1.1] font-bold text-brand-text">
      <small className="mb-0.5 block font-sans text-[13px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {when}
      </small>
      {note}
    </p>
    <div className="lp-art">{children}</div>
  </div>
)

/**
 * The landing page for logged-out visitors: A6 Scrapbook with the A3 footer
 * (#28, #30). Fully static, so it is cacheable whole. Signed-in Members never
 * see it: the Worker sends them from `/` straight to My Recipes.
 */
const Landing = () => (
  <div className="flex min-h-dvh flex-col">
    <header className="flex h-16 items-center px-5 md:h-[72px] md:px-14">
      <Logo />
    </header>

    <main>
      <section className="relative isolate grid min-h-[calc(80svh-64px)] content-center px-7 pb-[8%] md:min-h-[calc(80svh-72px)] md:justify-items-center md:px-14 md:pb-[6%] md:text-center">
        <Doodles />
        <h1 className="relative z-10 max-w-[760px] font-serif text-[44px] leading-[1.08] md:text-[72px]">
          Every recipe has a story. <em className="text-brand-text not-italic">Keep it.</em>
        </h1>
        <p className="relative z-10 mt-[22px] mb-10 max-w-[760px] text-lg text-muted-foreground md:mt-7 md:mb-11 md:text-xl">
          One recipe, from a notebook page to the family table.
        </p>
        <div className="relative z-10">
          <ContinueWithGoogle />
        </div>
      </section>

      <section aria-label="One recipe's story" className="lp-book mt-10 md:mt-6">
        <Stop when="1987" note="Nani wrote it down.">
          <NotebookPage />
        </Stop>
        <Arrow dir="down" />
        <Stop when="Today" note="You snap it. We copy it out.">
          <DraftCard />
        </Stop>
        <Arrow dir="down" />
        <Stop when="Tonight" note="You cook it, one step at a time.">
          <CookStep />
        </Stop>
        <Arrow dir="down" />
        <Stop when="Next Eid" note="The whole family has it.">
          <GroupPage />
        </Stop>
        <Arrow dir="right" />
        <Arrow dir="turn" />
        <Arrow dir="left" />
      </section>

      <section className="grid justify-items-center gap-[18px] px-7 pt-10 pb-10 text-center md:gap-3.5 md:px-14 md:pt-9">
        <Drawing technique="plate" className="h-28 w-[150px] text-draw" />
        <h2 className="font-serif text-3xl">Hope it tastes the way you remember.</h2>
        <ContinueWithGoogle />
        <p className="text-sm text-muted-foreground">Free with your Google account</p>
      </section>
    </main>

    <SiteFooter />
  </div>
)

export const Route = createFileRoute("/")({
  headers: landingPageHeaders,
  head: () => ({
    meta: [
      { title: "Recipe Dock - Every recipe has a story. Keep it." },
      {
        name: "description",
        content:
          "Keep your family's recipes in one place. Snap a handwritten page, cook it one step at a time, and share it with your family.",
      },
    ],
    links: landingFontPreloads,
  }),
  component: Landing,
})
