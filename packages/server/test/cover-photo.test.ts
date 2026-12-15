import { describe, expect, it } from "vitest"

import { setup } from "./harness.ts"
import {
  confirmCoverPhoto,
  type CoverUploadJson,
  coverPhoto,
  jpeg,
  requestCoverUpload,
  uploadAsBrowser,
  uploadCoverPhoto,
} from "./photos.ts"
import {
  createDraft,
  createPublished,
  newRecipe,
  publishableRecipe,
  type RecipeJson,
  save,
} from "./recipes.ts"

describe("Uploading a Cover Photo", () => {
  it("goes straight to storage, then shows on the owner's Recipe", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha)
    const large = jpeg(150_000)
    const small = jpeg(15_000)

    const res = await requestCoverUpload(api, aisha, { large: 150_000, small: 15_000 })
    expect(res.status).toBe(200)
    const { photoId, uploads } = await res.json<CoverUploadJson>()
    expect(await uploadAsBrowser(uploads.large, large)).toBe(200)
    expect(await uploadAsBrowser(uploads.small, small)).toBe(200)
    expect((await confirmCoverPhoto(api, aisha, photoId)).status).toBe(200)
    const saved = await save(api, aisha, draft, newRecipe({ coverPhotoId: photoId }))

    expect(saved.status).toBe(200)
    expect((await saved.json<RecipeJson>()).coverPhotoId).toBe(photoId)
    const shown = await coverPhoto(api, aisha, draft.id, photoId, "small")
    expect(shown.status).toBe(200)
    expect(shown.headers.get("content-type")).toBe("image/jpeg")
    expect((await shown.arrayBuffer()).byteLength).toBe(15_000)
  })

  it("signs the size and type in, so a different upload is rejected", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const res = await requestCoverUpload(api, aisha, { large: 150_000, small: 15_000 })
    const { uploads } = await res.json<CoverUploadJson>()

    expect(await uploadAsBrowser(uploads.large, jpeg(900_000))).toBe(403)
    expect(await uploadAsBrowser(uploads.large, jpeg(150_000), "image/png")).toBe(403)
  })

  it.each([
    ["isn't a JPEG", { large: 150_000, small: 15_000 }, "image/png"],
    ["is too big", { large: 20_000_000, small: 15_000 }, "image/jpeg"],
    ["has a small copy that is too big", { large: 150_000, small: 2_000_000 }, "image/jpeg"],
    ["is empty", { large: 0, small: 15_000 }, "image/jpeg"],
  ])("is refused when it %s", async (_, sizes, type) => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })

    expect((await requestCoverUpload(api, aisha, sizes, type)).status).toBe(422)
  })

  it("can't be confirmed before both copies are stored", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const res = await requestCoverUpload(api, aisha, { large: 150_000, small: 15_000 })
    const { photoId, uploads } = await res.json<CoverUploadJson>()
    await uploadAsBrowser(uploads.large, jpeg(150_000))

    expect((await confirmCoverPhoto(api, aisha, photoId)).status).toBe(422)
  })

  it("needs a signed-in Member", async () => {
    const api = setup()

    const res = await api.call("/api/photos/covers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ contentType: "image/jpeg", sizes: { large: 1, small: 1 } }),
    })

    expect(res.status).toBe(401)
  })
})

describe("A Recipe's Cover Photo", () => {
  it("must be one the owner uploaded", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const bilalsPhoto = await uploadCoverPhoto(api, bilal)
    const draft = await createDraft(api, aisha)

    const never = await save(api, aisha, draft, newRecipe({ coverPhotoId: crypto.randomUUID() }))
    const someoneElses = await save(api, aisha, draft, newRecipe({ coverPhotoId: bilalsPhoto }))

    expect(never.status).toBe(422)
    expect(someoneElses.status).toBe(422)
  })

  it("is seen by whoever can see the Recipe, and nobody else", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const photoId = await uploadCoverPhoto(api, aisha)
    const shared = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ coverPhotoId: photoId }),
    )
    const secret = await createPublished(
      api,
      aisha,
      "private",
      publishableRecipe({ coverPhotoId: photoId }),
    )

    expect((await coverPhoto(api, bilal, shared.id, photoId, "large")).status).toBe(200)
    expect((await coverPhoto(api, bilal, secret.id, photoId, "large")).status).toBe(404)
  })

  it("shows on My Recipes", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const photoId = await uploadCoverPhoto(api, aisha)
    await createDraft(api, aisha, newRecipe({ title: "Karahi", coverPhotoId: photoId }))

    const page = await (
      await api.call("/api/me/recipes", { as: aisha })
    ).json<{
      recipes: ReadonlyArray<{ coverPhotoId: string | null }>
    }>()

    expect(page.recipes.map(({ coverPhotoId }) => coverPhotoId)).toEqual([photoId])
  })

  it("replaced or removed, the old photo is erased", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const first = await uploadCoverPhoto(api, aisha)
    const second = await uploadCoverPhoto(api, aisha)
    const draft = await createDraft(api, aisha, newRecipe({ coverPhotoId: first }))

    const replaced = await (
      await save(api, aisha, draft, newRecipe({ coverPhotoId: second }))
    ).json<RecipeJson>()
    const removed = await (
      await save(api, aisha, replaced, newRecipe({ coverPhotoId: null }))
    ).json<RecipeJson>()

    expect(removed.coverPhotoId).toBeNull()
    expect((await coverPhoto(api, aisha, draft.id, first, "large")).status).toBe(404)
    expect((await coverPhoto(api, aisha, draft.id, second, "large")).status).toBe(404)
  })

  it("never blocks publishing", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })

    const recipe = await createPublished(api, aisha, "private", publishableRecipe())

    expect(recipe.coverPhotoId).toBeNull()
  })
})
