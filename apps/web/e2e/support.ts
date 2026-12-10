import { type APIRequestContext, expect, type Page } from "@playwright/test"

/** The local stack's default; deployed stages get it from the environment. */
const TEST_SIGNIN_SECRET = process.env["TEST_SIGNIN_SECRET"] ?? "local-test-signin-secret"

/** Origin header required by Better Auth's CSRF check on non-local HTTPS stages. */
export const e2eOrigin = new URL(
  process.env["E2E_BASE_URL"] ?? `http://localhost:${process.env["RECIPE_DOCK_PORT"] ?? "5173"}`,
).origin

/**
 * Signs in exactly as Google would, through the test-only endpoint (real
 * Google cannot run in tests). The session cookie lands in the request
 * context, which for `page.request` is the page's. Returns the MemberId.
 */
export const signInAsNewMember = async (
  request: APIRequestContext,
  name: string,
): Promise<string> => {
  const sub = `e2e-${crypto.randomUUID()}`
  const res = await request.post("/api/auth/test/sign-in", {
    headers: { "x-test-signin-secret": TEST_SIGNIN_SECRET, origin: e2eOrigin },
    data: { sub, name, email: `${sub}@example.com` },
  })
  expect(res.ok()).toBe(true)
  const body: unknown = await res.json()
  if (typeof body !== "object" || body === null || !("memberId" in body)) {
    throw new Error(`unexpected sign-in response: ${JSON.stringify(body)}`)
  }
  return String(body.memberId)
}

/** Phone layout (bottom tabs) versus desktop layout (sidebar). */
export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768
