import { expect, type Page } from "@playwright/test"

export type EditorStepTarget = 2 | 3 | 4 | 5 | "last" | "review"

/**
 * Advances the 6-step recipe editor by clicking Continue (or Skip for now when
 * `skip: true`) and awaiting the next step marker.
 */
export const advanceEditorStep = async (
  page: Page,
  target: EditorStepTarget,
  options?: { readonly skip?: boolean },
): Promise<void> => {
  const buttonName = options?.skip === true ? "Skip for now" : "Continue"
  await page.getByRole("button", { name: buttonName }).click()
  if (target === "review") {
    await expect(page.getByRole("heading", { name: "Look it over" })).toBeVisible()
    return
  }
  const label = target === "last" ? "Last step" : `Step ${target} of 6`
  await expect(page.getByText(label)).toBeVisible()
}
