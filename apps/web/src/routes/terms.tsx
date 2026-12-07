import { createFileRoute } from "@tanstack/react-router"

import { LegalPage } from "../components/legal-page.tsx"
import { legalPageHeaders } from "../lib/cache-headers.ts"
import { legal } from "../lib/legal.ts"

/** Placeholder wording that follows the outline fixed in #31. */
const Terms = () => (
  <LegalPage
    title="Terms"
    lastUpdated={legal.lastUpdated}
    inShort={[
      "Recipe Dock is free, for anyone 16 or older with a Google account.",
      "Your recipes stay yours. We only use them to run the service.",
      "Post only what you have the right to post.",
      "Check allergens and food safety yourself.",
      "If we ever shut down, you get 30 days' notice and your data.",
    ]}
    sections={[
      {
        title: "Who can use it",
        body: <p>Anyone 16 or older, one person per Google account.</p>,
      },
      {
        title: "Your content stays yours",
        body: (
          <p>
            You keep every right to what you post. You give Recipe Dock a free, worldwide,
            non-exclusive licence only to run the service: to store, copy and resize it, show it to
            whoever its visibility allows, and show the signed-out teaser for public recipes. The
            licence ends when the content is erased. Other members may view and cook from it,
            nothing more. We never use it to promote Recipe Dock without asking you.
          </p>
        ),
      },
      {
        title: "What you can post",
        body: (
          <p>
            Only what you have the right to post. Your own and family recipes are fine. Don't copy
            cookbook text or photos wholesale. No spam, abuse or illegal content.
          </p>
        ),
      },
      {
        title: "Reporting content",
        body: (
          <p>
            Members can report public content in the app. Anyone, including copyright holders and
            people without an account, can write to {legal.contactEmail} saying what, where and why.
            Moderators may hide content and always tell the author why. Appeals go by email.
          </p>
        ),
      },
      {
        title: "Suspension",
        body: (
          <p>
            We may suspend or remove an account for serious or repeated breaches. You see the reason
            when you sign in, and can still download your data for 30 days before removal.
          </p>
        ),
      },
      {
        title: "Cooking safely",
        body: (
          <p>
            Recipes are written by members and not checked by us. Check allergens and food safety
            yourself. Imported drafts may contain reading mistakes until their owner checks them.
          </p>
        ),
      },
      {
        title: "The service",
        body: (
          <p>
            Recipe Dock is free, provided as is, and may change. If it shuts down, you get at least
            30 days' notice in the app, with "Download my data" working throughout.
          </p>
        ),
      },
      {
        title: "Liability",
        body: (
          <p>
            Limited as far as the law allows. Liability for intent, gross negligence and harm to
            life, body or health is never excluded.
          </p>
        ),
      },
      {
        title: "Governing law",
        body: (
          <p>
            The law of {legal.ownerCountry} applies. If you live in the EU, you keep the consumer
            protections of your own country.
          </p>
        ),
      },
      {
        title: "Changes",
        body: (
          <p>
            We tell you in the app at least 30 days before any significant change. Using Recipe Dock
            after that means you accept it.
          </p>
        ),
      },
    ]}
  />
)

export const Route = createFileRoute("/terms")({
  headers: legalPageHeaders,
  head: () => ({ meta: [{ title: "Terms - Recipe Dock" }] }),
  component: Terms,
})
