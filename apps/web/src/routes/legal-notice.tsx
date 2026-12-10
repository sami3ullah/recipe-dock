import { createFileRoute } from "@tanstack/react-router"

import { LegalPage } from "../components/legal-page.tsx"
import { legalPageHeaders } from "../lib/cache-headers.ts"
import { legal } from "../lib/legal.ts"

/**
 * The Legal notice (Impressum). Needed only if the owner lives in Germany
 * (#31); the owner's country is still unknown, so it is built and linked.
 * If they don't, delete this route and its links (footer and Settings).
 */
const LegalNotice = () => (
  <LegalPage
    title="Legal notice"
    lastUpdated={legal.lastUpdated}
    inShort={[
      "Recipe Dock is a free, non-commercial service run by a private individual.",
      `Contact: ${legal.contactEmail}`,
    ]}
    sections={[
      {
        title: "Provider",
        body: (
          <p>
            {legal.ownerName}
            <br />
            {legal.ownerAddress}
          </p>
        ),
      },
      {
        title: "Contact",
        body: <p>Email: {legal.contactEmail}</p>,
      },
      {
        title: "Responsible for content",
        body: (
          <p>
            {legal.ownerName}, at the address above. Members are responsible for the recipes and
            comments they post.
          </p>
        ),
      },
    ]}
  />
)

export const Route = createFileRoute("/legal-notice")({
  headers: legalPageHeaders,
  head: () => ({ meta: [{ title: "Legal notice - Recipe Dock" }] }),
  component: LegalNotice,
})
