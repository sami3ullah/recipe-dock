import { type APIRequestContext, expect, test } from "@playwright/test"

import { isPhone, signInAsNewMember } from "./support.ts"

test.skip(
  process.env["CF_ACCESS_CLIENT_ID"] !== undefined,
  "Service worker script fetch cannot attach Cloudflare Access service-token headers; covered by e2e-local",
)

const createPublishedRecipe = async (
  request: APIRequestContext,
  title: string,
  linkedRecipeId: string | null = null,
) => {
  const created = await request.post("/api/recipes", {
    data: {
      title,
      description: `Description for ${title}.`,
      yield: { count: 4, noun: "servings" },
      totalTime: 30,
      ingredientSections: [],
      ingredients: [
        {
          id: "ing-1",
          sectionId: null,
          quantity: { amount: 2, upTo: null },
          unit: "tbsp",
          name: linkedRecipeId === null ? "coriander seeds" : "garam masala",
          note: "",
          optional: false,
          linkedRecipeId,
        },
      ],
      tips: [],
      steps: [
        {
          id: "step-1",
          text: `Toast the spices gently for ${title}.`,
          ingredients: [{ ingredientId: "ing-1", amount: null }],
          tips: [],
        },
      ],
    },
  })
  expect(created.ok()).toBe(true)
  const recipe: unknown = await created.json()
  if (
    typeof recipe !== "object" ||
    recipe === null ||
    !("id" in recipe) ||
    !("version" in recipe)
  ) {
    throw new Error(`unexpected create response: ${JSON.stringify(recipe)}`)
  }
  const published = await request.post(`/api/recipes/${String(recipe.id)}/publish`, {
    data: { baseVersion: recipe.version, visibility: "private" },
  })
  expect(published.ok()).toBe(true)
  return String(recipe.id)
}

test("offline journey: open Recipe, go offline, cold start, writes greyed out, sign-out wipes", async ({
  context,
  page,
}) => {
  await signInAsNewMember(page.request, "Bilal Ahmed")
  const suffix = crypto.randomUUID().slice(0, 8)
  const linkedTitle = `Masala ${suffix}`
  const openedTitle = `Biryani ${suffix}`
  const unopenedTitle = `Korma ${suffix}`

  const linkedId = await createPublishedRecipe(page.request, linkedTitle)
  const openedId = await createPublishedRecipe(page.request, openedTitle, linkedId)
  const unopenedId = await createPublishedRecipe(page.request, unopenedTitle)

  // Visit My Recipes so the service worker registers and caches the shell + list.
  await page.goto("/recipes")
  await expect(page.getByRole("heading", { level: 1, name: "My Recipes" })).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(openedTitle) })).toBeVisible()

  // Wait for the service worker to activate and take control.
  await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return
    await navigator.serviceWorker.ready
    if (navigator.serviceWorker.controller === null) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), {
          once: true,
        })
      })
    }
  })

  // Open the primary Recipe so it (and its direct Linked Recipe) are kept offline.
  await page.getByRole("link", { name: new RegExp(openedTitle) }).click()
  await expect(page.getByRole("heading", { level: 1, name: openedTitle })).toBeVisible()
  await expect(page.getByRole("button", { name: /Favorite/ })).toBeVisible()
  await page.getByRole("checkbox", { name: /garam masala/ }).check()

  // Wait for the primary Recipe and its direct Linked Recipe detail queries to be persisted.
  await expect
    .poll(async () =>
      page.evaluate(
        ({ oId, lId }) => {
          const raw = window.localStorage.getItem("rd-query-cache-v1")
          if (raw === null) return false
          const parsed: unknown = JSON.parse(raw)
          if (typeof parsed !== "object" || parsed === null || !("clientState" in parsed)) {
            return false
          }
          const state = parsed.clientState
          if (typeof state !== "object" || state === null || !("queries" in state)) {
            return false
          }
          const { queries } = state
          if (!Array.isArray(queries)) return false
          const hasDetail = (id: string) =>
            queries.some((q: unknown) => {
              if (typeof q !== "object" || q === null || !("queryKey" in q)) return false
              const key = q.queryKey
              return (
                Array.isArray(key) && key[0] === "recipes" && key[1] === "detail" && key[2] === id
              )
            })
          return hasDetail(oId) && hasDetail(lId)
        },
        { oId: openedId, lId: linkedId },
      ),
    )
    .toBe(true)

  // Reload once under SW control so dev-mode modules are cached by the SW too.
  await page.reload()
  await expect(page.getByRole("heading", { level: 1, name: openedTitle })).toBeVisible()
  await page.waitForLoadState("networkidle")

  // Go offline and reopen from a cold start (fresh page load).
  await context.setOffline(true)
  await page.reload()

  // App trusts the last sign-in offline and renders the kept Recipe immediately.
  await expect(page.getByRole("heading", { level: 1, name: openedTitle })).toBeVisible({
    timeout: 15_000,
  })
  await expect(page.getByRole("checkbox", { name: /garam masala/ })).toBeChecked()

  // Quiet "Offline" pill is visible outside Cook Mode.
  const offlinePill = page.locator("output", { hasText: "Offline" }).nth(isPhone(page) ? 1 : 0)
  await expect(offlinePill).toBeVisible()

  // Direct Linked Recipe opens offline in its sheet.
  await page.getByRole("button", { name: "How to make garam masala" }).click()
  await expect(page.getByRole("dialog")).toContainText(
    `Toast the spices gently for ${linkedTitle}.`,
  )
  await page.keyboard.press("Escape")

  // Writes (Favorite, Edit) are greyed out offline and show a clear toast.
  const favoriteBtn = page.getByRole("button", { name: /Favorite/ })
  await expect(favoriteBtn).toHaveAttribute("aria-disabled", "true")
  await favoriteBtn.click({ force: true })
  await expect(page.getByText("You're offline. Reconnect to make changes.")).toBeVisible()

  const editBtn = page.getByRole("button", { name: "Edit" })
  await expect(editBtn).toHaveAttribute("aria-disabled", "true")

  // Cook Mode works offline, with NO "Offline" pill inside it.
  if (isPhone(page)) {
    await page.getByRole("button", { name: /Ready to cook\?/ }).click()
  } else {
    await page.getByRole("button", { name: "Start cooking" }).click()
  }
  await expect(page.getByTestId("cook-mode")).toBeVisible()
  await expect(page.getByText("Offline", { exact: true })).toHaveCount(0)

  // A never-opened Recipe shows "not available offline yet".
  await page.goto(`/recipes/${unopenedId}`)
  await expect(page.getByText("This Recipe isn't available offline yet")).toBeVisible()

  // Go back online and sign out: every kept Recipe, tick and cached asset is wiped.
  await context.setOffline(false)
  await page.goto("/settings")
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible()
  await page.getByRole("button", { name: "Sign out" }).click()
  await page.waitForURL((url) => url.pathname === "/")

  const leftover = await page.evaluate(async () => {
    const cacheKeys = "caches" in window ? await caches.keys() : []
    return {
      localStorageKeys: Object.keys(window.localStorage),
      cacheKeys,
    }
  })
  expect(leftover.localStorageKeys).toEqual([])
  expect(leftover.cacheKeys).toEqual([])
})
