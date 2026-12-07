# Does Google sign-in need a privacy policy link on the home page?

Research for ticket #29. Researched 2026-12-07 against Google Cloud Help Center (OAuth App Verification and Google Auth Platform articles), Google Identity developer docs and the Google APIs Terms of Service / API Services User Data Policy. Help Center articles show no "last updated" date (only "(c)2026 Google"); they were fetched on 2026-12-07. Dates are noted where the page shows one.

Context: Recipe Dock is a web app on its own domain. Its only sign-in is "Sign in with Google" through Better Auth, requesting `openid email profile` (all non-sensitive). The home page is static, with a logo-only header, no footer and no Privacy link.

## Answer in short

**Yes, once the app is in production for the public, it needs a Privacy link on the home page.** Sign-in does not technically break without one, though.

1. **Policy (required for every production app, verified or not).** Google's OAuth 2.0 Policies say every production app "must have a publicly accessible home page" that includes "links to terms of service and a privacy policy". The User Data Policy says you "must list the privacy policy URL in your OAuth client configuration when your application is made available to the public." These apply to apps that use OAuth only for OpenID Connect sign-in, and "regardless of whether they have been verified".
2. **Enforcement (brand verification).** With only non-sensitive scopes, Google does not force verification. But without brand verification, an External app in production shows **only its domain** on the consent screen, not the "Recipe Dock" name or logo. Brand verification checks the home page, and one of its listed failures is "Your homepage does not include an easily accessible link to your privacy policy." The Branding page also requires the home page, privacy policy and terms of service links before you can submit at all.
3. **No unverified-app screen and no 100-user cap** apply to `openid email profile`. Those apply only to sensitive or restricted scopes. In Testing mode these basic scopes are also exempt from the test-user list, the warning and the 7-day expiry.

**Recommendation:** add a visible "Privacy" link (and a "Terms" link, which the OAuth policy also lists) on the public home page. A small footer works. Point it at a privacy policy page on the same domain. Make sure the home page describes what Recipe Dock does. Set the same URLs on the Google Auth Platform Branding page, then run brand verification so the consent screen shows the app name and logo.

## 1. Is brand verification required for non-sensitive scopes only?

**Not required.** It is needed only if you want the name and logo shown.

- [OAuth App Verification Help Center](https://support.google.com/cloud/answer/13463073): "If your app utilizes only non-sensitive scopes, it is not mandatory for your app to complete the app verification process. However, if you want your app to display an app name and logo on the OAuth consent screen, you will need to complete a lighter-weight verification process known as "brand-verification"."
- [Submit for brand verification](https://developers.google.com/identity/verification/authentication-verification) (Google Identity docs, last updated 2026-11-18): "Your app requires verification if it meets all the following criteria: In the Google API Console, your app's configuration is set for a user type of External and a published status of Published. [...] You want your app to display a logo or display name on the OAuth consent screen."
- [Manage OAuth App Branding](https://support.google.com/cloud/answer/15549049):
  - "For External apps in production, you must submit your app for verification in order for your app name and/or logo to be displayed to all users. Verification is not required if your app is configured with a user type of Personal or Internal, or while its publishing status is set to Testing."
  - "Your brand must be verified if you want your application logo and application name to be visible to users on the consent screen. Without verification, only your application domain will be visible to users."
  - "The app name will be displayed on the OAuth consent screen only if your app has been verified."

### What happens without it

- **Consent screen:** shows only the domain, not the name or logo (quote above).
- **Unverified-app screen:** not shown for non-sensitive scopes. [Unverified apps](https://support.google.com/cloud/answer/7454865): "An unverified app is an app or Apps Script that requests a sensitive or restricted OAuth scope, but hasn't gone through the Google verification process." The warning is shown when the app "uses sensitive or restricted scopes" without verification, or when the scopes in code differ from those configured. [Manage App Audience](https://support.google.com/cloud/answer/15549945): "Google will display an Unverified apps warning message if your project's OAuth clients request authorization of scopes considered sensitive or restricted before your project has completed verification for those scopes."
- **100-user cap:** does not apply. [Manage App Audience](https://support.google.com/cloud/answer/15549945): "The user cap limits the number of users that can grant permission to your app when requesting unapproved sensitive or restricted scopes." The quota table applies to "Apps that present the unverified app screen to users".
- **Google's stated downside (recommendation, not a rule):** [Submit for brand verification](https://developers.google.com/identity/verification/authentication-verification): "If your app's branding information remains unverified, it might result in decreased user trust of your request for their data, which can lead to fewer user authorizations and more revocations later."

### Does publishing status matter?

Yes.

- **Testing:** [Manage App Audience](https://support.google.com/cloud/answer/15549945) says Testing is normally limited to 100 listed test users, with a warning and 7-day authorization expiry. Then: "The only exception to this behavior is if your app requests a subset of the following: name, email address, and user profile (through the userinfo.email, userinfo.profile, openid scopes or their OpenID Connect equivalents). For such requests, your users do not need to be in the trusted user list, they will not see a warning message, and their authorizations will not expire after 7 days. If your app uses Sign in with Google to authenticate users then this exception also applies." Brand verification is "not required [...] while its publishing status is set to Testing" ([Branding](https://support.google.com/cloud/answer/15549049)). Whether the name and logo display in Testing is not stated explicitly.
- **In production:** "Your project's configuration may be subject to verification before its name and logo are displayed on an authorization screen or before it may request authorization of sensitive or restricted scopes." ([Manage App Audience](https://support.google.com/cloud/answer/15549945)).
- Google wants real apps in production: "Your "production" tier project should have a published status of "In Production". You should only submit "production" tier projects for verification." ([When is verification not needed](https://support.google.com/cloud/answer/13464323)).

## 2. Home page requirements for brand verification

### Exact wording

[Verification requirements](https://support.google.com/cloud/answer/13464321) and [Manage OAuth App Branding](https://support.google.com/cloud/answer/15549049) use identical wording:

> Your app homepage must meet the following requirements:
> - The homepage must be hosted on a verified domain you own
> - The homepage must accurately represent and identify your app or brand
> - The homepage must describe your app's functionality to its users. Your homepage can not be only a login page
> - You must add the link of your privacy policy to your homepage and this link should match the link you added on your OAuth consent screen configuration

> Your Privacy Policy and in-product privacy notifications must meet the following requirements:
> - The Privacy Policy should be hosted within the domain that hosts your homepage
> - The Privacy Policy should be linked on your homepage so that users can find this information easily
> - The Privacy Policy must be linked from the OAuth consent screen on the Google API Console
> - The Privacy Policy linked on your homepage and the one linked on the app's OAuth consent screen should be same
> - The Privacy Policy, together with your product-specific privacy disclosures, must disclose how your app accesses, uses, stores, and/or shares Google user data.
> - [...]
> - In-product privacy notifications must be prominently displayed in your app interface so that users can find this information easily.

[App Homepage quick reference guide](https://support.google.com/cloud/answer/13807376) (this is the reviewers' checklist):

> your app homepage must meet the following requirements:
> - Accurately represent and identify you app or brand
> - Fully describe your apps functionality to users
> - Explain with transparency the purpose for which your app requests user data
> - Hosted on a verified domain you own
> - Your homepage and privacy policy should not be hosted on a third-party platform where you can't verify that you own your subdomain. [...]
> - Include a link to your privacy policy (Note: this link should match the link you added on your consent screen configuration)
> - Visible to users without requiring them to log-in to your app

and the rejection finding:

> Your homepage does not include an easily accessible link to your privacy policy.
> Google's OAuth 2.0 policy states that every production application must have a homepage that includes a link to a privacy policy. The homepage you submitted does not include a reference to your privacy policy.

[Submit for brand verification](https://developers.google.com/identity/verification/authentication-verification) (2026-11-18):

> - Your home page must be publicly accessible, and not just accessible to your site's logged-in users.
> - The relevance of your home page to the app that's under review must be clear.
> - Links to your app's listing on the Google Play Store or its Facebook page aren't considered valid application home pages.
>
> The privacy policy must be visible to users, hosted within the same domain as your application's home page, and linked to on the OAuth consent screen of the Google API Console. Note that the home page must include a description of the app's functionality, as well as links to the privacy policy and optional terms of service.

[OAuth 2.0 Policies](https://developers.google.com/identity/protocols/oauth2/policies) (last modified 2026-08-05), which apply "to all developers who use OAuth 2.0, which includes OpenID Connect for authentication only":

> **Host a homepage for production apps**
> Every production app that uses OAuth 2.0 must have a publicly accessible home page. The homepage must include a description of the app's functionality, as well as links to terms of service and a privacy policy. The homepage must exist on a verified domain under your ownership.

### Checklist, with required vs recommended

| Question | Answer | Strength | Source |
|---|---|---|---|
| Must the home page link to the privacy policy? | Yes | **Required** ("must") | 13464321, 15549049, 13807376, OAuth 2.0 Policies |
| Must the link be on the home page itself (the URL set as "Application home page")? | Yes. The fix is "Update your existing homepage to include a link to your privacy policy" or to configure a different home page URL that has one. | **Required** | 13807376 |
| Position (footer, header)? | Not specified. It only has to be "easily accessible" or "linked on your homepage so that users can find this information easily". A footer link is fine. | Unspecified; "easily" is the test | 13464321, 13807376 |
| Link text? | Not specified. Use "Privacy Policy" or "Privacy" for clarity. | Unspecified | none |
| Same URL as the consent screen's privacy policy URL? | Yes | "must add ... and this link **should** match"; "should be same" | 13464321 |
| Privacy policy on the same domain as the home page? | Yes | "should" (Help Center); "must be ... hosted within the same domain" (Identity docs) | 13464321, authentication-verification |
| Home page on a verified domain you own? | Yes, verified in Google Search Console. All authorized domains must be verified. | **Required** | 13464321, authentication-verification |
| Publicly reachable without sign-in? | Yes. "Your homepage is behind a login page" is a listed failure. | **Required** | 13807376, authentication-verification, OAuth 2.0 Policies |
| Must describe the app's purpose and functionality? | Yes, and it "can not be only a login page". The quick guide also says "Explain with transparency the purpose for which your app requests user data". | **Required** | 13464321, 13807376 |
| Static URL, no redirect to another domain, no URL shortener? | Yes | **Required** | 13807376 |
| Terms of service? | Mixed. The OAuth 2.0 Policies require "links to terms of service and a privacy policy" on the home page. The Identity docs call ToS "optional". The Branding page says the home page, privacy policy and ToS links "are required for all external production apps. You will not be able to submit your app for verification if it is missing these links." The older Unverified apps page says "Add URLs for your homepage and Terms of Service if you have them." | Safest reading: **provide ToS too** | OAuth 2.0 Policies, 15549049, authentication-verification, 7454865 |
| Privacy policy content | Must disclose how the app "accesses, uses, stores, and/or shares Google user data". Use must be limited to what it discloses. | **Required** | 13464321, User Data Policy |

The Branding page also says: "The App Domain allows you to specify your home page, privacy policy, and terms of service links. It is recommended that you provide these links so users can learn more about your application and data practices. Note : These links are required for all external production apps." ([15549049](https://support.google.com/cloud/answer/15549049)).

### Policy obligations that apply even without verification

- [When is verification not needed](https://support.google.com/cloud/answer/13464323): "All apps that integrate with Google APIs are required to comply with Google's API Services User Data Policy regardless of whether they have been verified."
- [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy) (last updated 2024-02-15): "You must publish a privacy policy that fully documents how your application interacts with user data. You must list the privacy policy URL in your OAuth client configuration when your application is made available to the public. Your Privacy Policy and all in-product privacy notifications should be accurate, comprehensive, and easily accessible." Also: "Your privacy policy and any in-product notifications regarding data use should be prominently displayed in your application interface so that users can find this information easily."
- [Google APIs Terms of Service](https://developers.google.com/terms) section 3(d) (last modified 2021-11-09): "You will provide and adhere to a privacy policy for your API Client that clearly and accurately describes to users of your API Client what user information you collect and how you use and share such information (including for advertising) with Google and third parties."

## 3. What happens to sign-in while it is missing, pending or rejected

For `openid email profile` only:

- **Missing (not verified, in production):** sign-in keeps working. The consent screen shows only the domain ([15549049](https://support.google.com/cloud/answer/15549049)). There is no unverified-app screen and no user cap, because those apply only to sensitive or restricted scopes ([7454865](https://support.google.com/cloud/answer/7454865), [15549945](https://support.google.com/cloud/answer/15549945)). The app is still out of line with the OAuth 2.0 Policies and User Data Policy above. Google's docs describe enforcement actions only in general terms (for example "Failure to act on timely notifications about your project could result in the loss of access to Google APIs", [13464321](https://support.google.com/cloud/answer/13464321)). They give no specific penalty for a missing home page link.
- **Pending:** "Branding modifications are not permitted while verification is in progress." Draft branding is "not visible to your users until they are verified and published" ([15549049](https://support.google.com/cloud/answer/15549049)). The live (published or unbranded) consent screen keeps working. For a change to an already verified app: "These changes will not be visible to the users till the app is reverified. These changes do not trigger the unverified app screen or the 100-user cap." ([Changes to approved app](https://support.google.com/cloud/answer/13464018)). The automated check "usually completes in a few minutes". Manual review "usually takes 2-3 business days" ([authentication-verification](https://developers.google.com/identity/verification/authentication-verification)).
- **Rejected / failed:** the status shows "Need to fix issues" with a "View issues" panel. You can fix the issues and re-verify, or request additional review ([15549049](https://support.google.com/cloud/answer/15549049)). Branding just stays unpublished, so sign-in continues with the domain-only screen. The FAQ's "access will no longer work" consequence applies only to rejection "for sensitive or restricted scopes" ([FAQ](https://support.google.com/cloud/answer/13463817)). The same goes for "Sign-in with Google temporarily disabled", which comes from exhausting the 100-user cap through sensitive or restricted scopes.
- **After passing:** "Compliant verification results are valid for 7 days. If you do not publish within that time frame, the status will change to Need to re-verify" ([15549049](https://support.google.com/cloud/answer/15549049)). Changing the name, logo, home page link or privacy policy link later requires brand verification again ([13464018](https://support.google.com/cloud/answer/13464018)).

## 4. EU / GDPR

None of the Google OAuth or verification pages above mention GDPR or the EU. The only related primary-source text is in the [Google APIs Terms of Service](https://developers.google.com/terms): section 3(d) requires compliance with "all applicable privacy laws and regulations including those applying to personal data". Section 1(i) applies the [Google Controller-Controller Data Protection Terms](https://privacy.google.com/businesses/gdprcontrollerterms) "To the extent required by data protection laws applicable to the parties' processing of personal data". GDPR's own transparency duties exist independently of Google and are out of scope here.

## Open points

- The docs do not say whether the app name and logo appear on the consent screen for External apps in **Testing**. They only say verification is not required there.
- Google's sources disagree on Terms of Service: "optional" in the Identity docs, but "required" in the OAuth 2.0 Policies and the Branding page. Adding a Terms page avoids the question.

## Sources

- OAuth App Verification Help Center: https://support.google.com/cloud/answer/13463073
- Verification requirements: https://support.google.com/cloud/answer/13464321
- When is verification not needed: https://support.google.com/cloud/answer/13464323
- Manage OAuth App Branding: https://support.google.com/cloud/answer/15549049
- Manage App Audience: https://support.google.com/cloud/answer/15549945
- App Homepage (OAuth Quick Reference Guide): https://support.google.com/cloud/answer/13807376
- Unverified apps: https://support.google.com/cloud/answer/7454865
- Submitting your app for verification: https://support.google.com/cloud/answer/13461325
- Changes to approved app: https://support.google.com/cloud/answer/13464018
- OAuth verification FAQ: https://support.google.com/cloud/answer/13463817
- Submit for brand verification (Google Identity, last updated 2026-11-18): https://developers.google.com/identity/verification/authentication-verification
- OAuth 2.0 Policies (last modified 2026-08-05): https://developers.google.com/identity/protocols/oauth2/policies
- Google API Services User Data Policy (last updated 2024-02-15): https://developers.google.com/terms/api-services-user-data-policy
- Google APIs Terms of Service (last modified 2021-11-09): https://developers.google.com/terms
