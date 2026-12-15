import { Logo } from "@recipe-dock/ui/components/logo"
import type { ReactNode } from "react"

import { SiteFooter } from "./site-footer.tsx"

export interface LegalSection {
  readonly title: string
  readonly body: ReactNode
}

/**
 * A static legal page (#31): "Last updated" at the top, an "In short" box as
 * section 1, then the numbered sections. Styled like the landing page and
 * cacheable whole.
 */
export const LegalPage = ({
  title,
  lastUpdated,
  inShort,
  sections,
}: {
  readonly title: string
  /** e.g. "7 December 2026" */
  readonly lastUpdated: string
  readonly inShort: ReadonlyArray<string>
  readonly sections: ReadonlyArray<LegalSection>
}) => (
  <div className="flex min-h-dvh flex-col">
    <header className="flex h-16 items-center px-5 md:h-[72px] md:px-14">
      <a href="/" aria-label="Recipe Dock home">
        <Logo />
      </a>
    </header>
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 pt-6 pb-16">
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-4xl md:text-5xl">{title}</h1>
        <p className="text-sm text-muted-foreground">Last updated {lastUpdated}</p>
      </div>

      <section
        aria-labelledby="in-short"
        className="flex flex-col gap-3 rounded-2xl bg-blush p-6 dark:bg-accent"
      >
        <h2 id="in-short" className="font-serif text-2xl">
          1. In short
        </h2>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          {inShort.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      {sections.map((section, i) => (
        <section key={section.title} className="flex flex-col gap-3 leading-relaxed">
          <h2 className="font-serif text-2xl">
            {i + 2}. {section.title}
          </h2>
          <div className="flex flex-col gap-3 text-foreground/90 [&_table]:w-full [&_table]:text-sm [&_td]:border-t [&_td]:py-2 [&_td]:pr-4 [&_td]:align-top [&_th]:pb-2 [&_th]:pr-4 [&_th]:text-left">
            {section.body}
          </div>
        </section>
      ))}
    </main>
    <SiteFooter />
  </div>
)
