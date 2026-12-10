import { expect, test } from "@playwright/test"

import { e2eOrigin, signInAsNewMember } from "./support.ts"

const TEST_SIGNIN_SECRET = process.env["TEST_SIGNIN_SECRET"] ?? "local-test-signin-secret"

test("a Member requests a Data Export in Settings and sees the 24-hour rate limit on repeat", async ({
  page,
}) => {
  await signInAsNewMember(page.request, "Aisha Khan")
  await page.goto("/settings")

  await expect(page.getByRole("heading", { name: "Your data" })).toBeVisible()
  await page.getByRole("button", { name: "Download my data" }).click()
  await expect(page.getByText(/Export requested/i)).toBeVisible()

  // Second click within 24 hours shows the rate-limit message
  await page.getByRole("button", { name: "Download my data" }).click()
  await expect(
    page.getByText(/already requested a data export in the last 24 hours/i),
  ).toBeVisible()
})

test("a Member deletes their account by typing delete, is signed out, and can restore on sign-in", async ({
  page,
}) => {
  const sub = `e2e-del-${crypto.randomUUID()}`
  const email = `${sub}@example.com`
  const signIn = async () => {
    const res = await page.request.post("/api/auth/test/sign-in", {
      headers: { "x-test-signin-secret": TEST_SIGNIN_SECRET, origin: e2eOrigin },
      data: { sub, name: "Tariq", email },
    })
    expect(res.ok()).toBe(true)
  }

  await signIn()
  await page.goto("/settings")

  await page.getByRole("link", { name: "Delete my account" }).click()
  await expect(page.getByRole("heading", { name: "Delete my account" })).toBeVisible()
  await expect(page.getByText(/30-day grace period/i)).toBeVisible()
  await expect(page.getByText(/Group Admin handover/i)).toBeVisible()
  await expect(page.getByText(/download your data/i)).toBeVisible()

  const confirmButton = page.getByRole("button", { name: "Delete my account" })
  await expect(confirmButton).toBeDisabled()

  await page.getByLabel(/Type .*delete.* to confirm/i).fill("nope")
  await expect(confirmButton).toBeDisabled()

  await page.getByLabel(/Type .*delete.* to confirm/i).fill("delete")
  await expect(confirmButton).toBeEnabled()
  await confirmButton.click()

  // Signed out immediately to landing page
  await page.waitForURL("/")

  // Sign back in with the same identity -> offered "Restore it?"
  await signIn()
  await page.goto("/recipes")
  await expect(
    page.getByRole("heading", { name: "Your account is scheduled for deletion" }),
  ).toBeVisible()

  await page.getByRole("button", { name: "Restore it?" }).click()
  await expect(page.getByRole("heading", { name: "My recipes" })).toBeVisible()
})

test("a suspended Member can still request Download my data from the suspension screen", async ({
  page,
  browser,
}) => {
  const memberId = await signInAsNewMember(page.request, "Suspended Sam")

  // Moderator suspends the Member
  const modCtx = await browser.newContext()
  const modSignIn = await modCtx.request.post("/api/auth/test/sign-in", {
    headers: { "x-test-signin-secret": TEST_SIGNIN_SECRET, origin: e2eOrigin },
    data: { sub: "e2e-moderator", name: "Moderator", email: "moderator@example.com" },
  })
  expect(modSignIn.ok()).toBe(true)
  const suspendRes = await modCtx.request.post(`/api/moderation/members/${memberId}/suspend`, {
    data: { reason: "Repeated spam" },
  })
  expect(suspendRes.ok()).toBe(true)
  await modCtx.close()

  await page.goto("/recipes")
  await expect(page.getByRole("heading", { name: "Your account has been suspended" })).toBeVisible()
  await page.getByRole("button", { name: "Download my data" }).click()
  await expect(page.getByText(/Export requested/i)).toBeVisible()
})
