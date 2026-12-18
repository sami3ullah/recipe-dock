import { cn } from "@recipe-dock/ui/lib/utils"

import { legal } from "../lib/legal.ts"

const linkClass = "underline underline-offset-[3px] decoration-line-strong hover:text-foreground"

/**
 * The site footer (#30): the claim, then Privacy, Terms and (when enabled by
 * operator country config) Legal notice. One row on desktop; on phone the
 * claim sits on its own line with the links in one row below.
 */
export const SiteFooter = ({ className }: { readonly className?: string }) => (
  <footer
    className={cn(
      "mt-auto flex flex-wrap gap-x-[18px] gap-y-1.5 border-t px-5 pt-[22px] pb-10 text-[13px] text-muted-foreground md:px-14",
      className,
    )}
  >
    <span className="basis-full md:basis-auto">
      No ads. No tracking cookies. · © {legal.copyrightYear}{" "}
      <a href={legal.websiteUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {legal.ownerName}
      </a>
    </span>
    <span className="hidden flex-1 md:block" />
    <a href="/privacy" className={linkClass}>
      Privacy
    </a>
    <a href="/terms" className={linkClass}>
      Terms
    </a>
    {legal.showLegalNotice ? (
      <a href="/legal-notice" className={linkClass}>
        Legal notice
      </a>
    ) : null}
  </footer>
)
