import { createFileRoute } from "@tanstack/react-router"

import { LegalPage } from "../components/legal-page.tsx"
import { legalPageHeaders } from "../lib/cache-headers.ts"
import { legal } from "../lib/legal.ts"

/** Placeholder wording that follows the outline fixed in #31. */
const Privacy = () => (
  <LegalPage
    title="Privacy Policy"
    lastUpdated={legal.lastUpdated}
    inShort={[
      "You sign in with Google. There is no other way in and no password.",
      "No ads, no tracking and no analytics.",
      "We never sell your data or Google's data about you.",
      "Your recipes are seen only by the people their visibility allows.",
      "You can download or delete everything at any time.",
    ]}
    sections={[
      {
        title: "Who we are",
        body: (
          <p>
            Recipe Dock is run by {legal.ownerName}, a private individual, at {legal.ownerAddress}.
            For privacy requests, moderation and takedown notices, write to {legal.contactEmail}.
          </p>
        ),
      },
      {
        title: "What we get from Google",
        body: (
          <>
            <p>
              Google's stable account id identifies you. Your Google name starts your display name,
              which you can edit. Your Google photo becomes your avatar.
            </p>
            <p>
              Your email address is stored only to match and contact you about your account. Other
              members never see it, and it is never used for marketing. Google user data is never
              sold, never used for ads and never shared beyond the service providers below.
            </p>
          </>
        ),
      },
      {
        title: "What you put in",
        body: (
          <p>
            Your recipes (drafts included), cover photos, the originals you import, comments, likes,
            favorites, group memberships, reports and, if you choose, your country. Who sees each
            follows its visibility.
          </p>
        ),
      },
      {
        title: "Import and AI",
        body: (
          <p>
            Photos and text you import go to an AI model run by Cloudflare (Workers AI) to create
            drafts. They are not used to train it and are not shared with anyone else. The original
            stays visible only to you.
          </p>
        ),
      },
      {
        title: "Service providers",
        body: (
          <table>
            <thead>
              <tr>
                <th>Provider</th>
                <th>What for</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Google</td>
                <td>Sign-in</td>
              </tr>
              <tr>
                <td>Cloudflare</td>
                <td>
                  Hosting, database, photo storage and AI reading of imports. Cloudflare is a US
                  company, so data is transferred under the EU-US Data Privacy Framework and
                  Cloudflare's standard contractual clauses.
                </td>
              </tr>
            </tbody>
          </table>
        ),
      },
      {
        title: "Legal grounds",
        body: (
          <p>
            Running your account and every feature is needed for our contract with you. Security,
            abuse prevention, short-lived logs and handling reports are our legitimate interest.
            Acting on notices of illegal content is a legal obligation. Nothing relies on consent.
          </p>
        ),
      },
      {
        title: "Cookies and storage",
        body: (
          <p>
            Only what is strictly necessary: the session cookie, local storage, the service worker
            and offline copies of recipes on your device. No analytics, ad cookies or third-party
            trackers, so there is no cookie banner. Signing out wipes this device.
          </p>
        ),
      },
      {
        title: "How long we keep things",
        body: (
          <table>
            <tbody>
              <tr>
                <td>Your account</td>
                <td>Until you delete it, plus a 30-day grace period</td>
              </tr>
              <tr>
                <td>Deleted recipes</td>
                <td>30 days</td>
              </tr>
              <tr>
                <td>Notifications</td>
                <td>90 days</td>
              </tr>
              <tr>
                <td>Data export links</td>
                <td>7 days</td>
              </tr>
              <tr>
                <td>Request logs at Cloudflare</td>
                <td>A few days</td>
              </tr>
              <tr>
                <td>Database restore points</td>
                <td>Up to 7 more days after erasure</td>
              </tr>
            </tbody>
          </table>
        ),
      },
      {
        title: "Your rights",
        body: (
          <p>
            Access and portability: "Download my data". Correction: Settings and the editor.
            Erasure: "Delete my account". Objection or anything else: {legal.contactEmail}. You can
            also complain to a data protection authority. Losing your Google account means losing
            your Recipe Dock account.
          </p>
        ),
      },
      { title: "Age", body: <p>You must be 16 or older to use Recipe Dock.</p> },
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

export const Route = createFileRoute("/privacy")({
  headers: legalPageHeaders,
  head: () => ({ meta: [{ title: "Privacy Policy - Recipe Dock" }] }),
  component: Privacy,
})
