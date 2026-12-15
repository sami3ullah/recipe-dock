import { expect, test } from "@playwright/test"

test("a logged-out visitor sees the landing page with a way in at the top and bottom", async ({
  page,
}) => {
  await page.goto("/")

  await expect(
    page.getByRole("heading", { level: 1, name: "Every recipe has a story. Keep it." }),
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(2)
  for (const note of [
    "Nani wrote it down.",
    "You snap it. We copy it out.",
    "You cook it, one step at a time.",
    "The whole family has it.",
  ]) {
    await expect(page.getByText(note)).toBeVisible()
  }
  await expect(page.getByText("Free with your Google account")).toBeVisible()

  const footer = page.getByRole("contentinfo")
  await expect(footer.getByText("No ads. No tracking cookies.")).toBeVisible()
  await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy")
  await expect(footer.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms")
  await expect(footer.getByRole("link", { name: "Legal notice" })).toHaveAttribute(
    "href",
    "/legal-notice",
  )
})

test("the landing and legal pages are static and cacheable", async ({ request }) => {
  for (const path of ["/", "/privacy", "/terms", "/legal-notice"]) {
    const res = await request.get(path, { maxRedirects: 0 })

    expect(res.status(), path).toBe(200)
    expect(res.headers()["cache-control"], path).toMatch(/^public, /)
    expect(res.headers()["set-cookie"], path).toBeUndefined()
  }
})

test("the background doodles loop gently", async ({ page }) => {
  await page.goto("/")

  const animated = await page
    .locator("[data-slot=doodles] .rd-drawing *")
    .evaluateAll((els) => els.filter((el) => getComputedStyle(el).animationName !== "none").length)
  expect(animated).toBeGreaterThan(0)
})

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" })

  test("the background doodles stay still", async ({ page }) => {
    await page.goto("/")

    const parts = page.locator("[data-slot=doodles] .rd-drawing *")
    await expect(parts.first()).toBeAttached()
    const animated = await parts.evaluateAll(
      (els) => els.filter((el) => getComputedStyle(el).animationName !== "none").length,
    )
    expect(animated).toBe(0)
  })
})

for (const [path, title] of [
  ["/privacy", "Privacy Policy"],
  ["/terms", "Terms"],
  ["/legal-notice", "Legal notice"],
] as const) {
  test(`${title} opens with "In short", then numbered sections`, async ({ page }) => {
    await page.goto(path)

    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
    await expect(page.getByText(/^Last updated /)).toBeVisible()
    await expect(page.getByRole("region", { name: "In short" })).toBeVisible()
    await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText(/^1\. /)
  })
}
