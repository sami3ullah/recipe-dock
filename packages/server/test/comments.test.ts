import { describe, expect, it } from "vitest"

import {
  commentOn,
  comments,
  deleteComment,
  editComment,
  engagementOf,
  postComment,
  thread,
} from "./engagement.ts"
import { setup } from "./harness.ts"
import { createDraft, createPublished, publish, publishableRecipe } from "./recipes.ts"

const texts = (list: ReadonlyArray<{ readonly text: string | null }>) =>
  list.map(({ text }) => text)

describe("Comments", () => {
  it("a Member who can see a Published Recipe comments, and everyone who can see it reads it", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    const karahi = await createPublished(api, aisha, "public")

    const res = await postComment(api, bilal, karahi.id, "  Made this tonight, so good!  ")

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      author: { id: bilal, displayName: "Bilal" },
      text: "Made this tonight, so good!",
      edited: false,
      deleted: false,
      replies: [],
    })
    expect(await thread(api, sana, karahi.id)).toMatchObject([
      { author: { displayName: "Bilal" }, text: "Made this tonight, so good!" },
    ])
    expect(await engagementOf(api, aisha, karahi.id)).toMatchObject({ commentCount: 1 })
  })

  it("the owner comments on their own Recipe", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const karahi = await createPublished(api, aisha, "private")

    expect((await postComment(api, aisha, karahi.id, "Note to self: less salt")).status).toBe(200)
  })

  it("a Draft has no Comments, not even for its owner", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const draft = await createDraft(api, aisha, publishableRecipe())

    expect((await postComment(api, aisha, draft.id, "Hello")).status).toBe(404)
    expect((await comments(api, aisha, draft.id)).status).toBe(404)
  })

  it("a Member can't read or join the thread of a Recipe they can't see", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "private")
    await commentOn(api, aisha, karahi.id, "Private thoughts")

    expect((await comments(api, bilal, karahi.id)).status).toBe(404)
    expect((await postComment(api, bilal, karahi.id, "Hi")).status).toBe(404)
  })

  it("a Comment written as the Recipe vanishes is refused as not available", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    // Bilal opens the thread, then Aisha narrows the Recipe before he posts.
    await thread(api, bilal, karahi.id)
    await publish(api, aisha, karahi, "private")

    const res = await postComment(api, bilal, karahi.id, "Lovely!")

    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ _tag: "RecipeNotAvailable" })
  })

  it("top-level Comments and replies are oldest first, replies one level deep", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const first = await commentOn(api, bilal, karahi.id, "First")
    const second = await commentOn(api, aisha, karahi.id, "Second")
    await commentOn(api, aisha, karahi.id, "Reply 1 to first", first.id)
    await commentOn(api, bilal, karahi.id, "Reply 2 to first", first.id)
    await commentOn(api, bilal, karahi.id, "Reply to second", second.id)

    const list = await thread(api, bilal, karahi.id)

    expect(texts(list)).toEqual(["First", "Second"])
    expect(texts(list[0]?.replies ?? [])).toEqual(["Reply 1 to first", "Reply 2 to first"])
    expect(texts(list[1]?.replies ?? [])).toEqual(["Reply to second"])
  })

  it("a reply to a reply is refused", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const top = await commentOn(api, bilal, karahi.id, "Top")
    const reply = await commentOn(api, aisha, karahi.id, "Reply", top.id)

    const res = await postComment(api, bilal, karahi.id, "Too deep", reply.id)

    expect(res.status).toBe(422)
    expect(await res.json()).toMatchObject({ _tag: "RepliesAreOneLevel" })
  })

  it("a reply must answer a Comment on the same Recipe", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const karahi = await createPublished(api, aisha, "public")
    const nihari = await createPublished(
      api,
      aisha,
      "public",
      publishableRecipe({ title: "Nihari" }),
    )
    const onNihari = await commentOn(api, aisha, nihari.id, "Nihari note")

    const res = await postComment(api, aisha, karahi.id, "Wrong thread", onNihari.id)

    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ _tag: "CommentNotAvailable" })
  })

  it("a Comment holds up to 1000 characters and can't be empty", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const karahi = await createPublished(api, aisha, "public")

    expect((await postComment(api, aisha, karahi.id, "a".repeat(1000))).status).toBe(200)
    expect((await postComment(api, aisha, karahi.id, "a".repeat(1001))).status).toBe(400)
    expect((await postComment(api, aisha, karahi.id, "   ")).status).toBe(400)
  })

  it("a Member posts about 30 Comments an hour, then waits", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    await api.clock.setTime(Date.UTC(2026, 11, 7))
    await Promise.all(
      Array.from({ length: 30 }, (_, i) => commentOn(api, bilal, karahi.id, `Comment ${i}`)),
    )

    const refused = await postComment(api, bilal, karahi.id, "One more")
    expect(refused.status).toBe(429)
    expect(await refused.json()).toMatchObject({ _tag: "CommentRateLimited" })
    // Others are not held back by Bilal's limit.
    expect((await postComment(api, aisha, karahi.id, "Thanks all")).status).toBe(200)

    await api.clock.adjust("1 hour")
    expect((await postComment(api, bilal, karahi.id, "One more")).status).toBe(200)
  })
})

describe("Editing and deleting Comments", () => {
  it("an author edits their Comment, and it shows as edited", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const mine = await commentOn(api, bilal, karahi.id, "Tasty")

    const res = await editComment(api, bilal, mine.id, "Very tasty")

    expect(res.status).toBe(200)
    expect(await thread(api, aisha, karahi.id)).toMatchObject([
      { text: "Very tasty", edited: true },
    ])
  })

  it("only the author may edit a Comment, not even the Recipe owner", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const his = await commentOn(api, bilal, karahi.id, "Tasty")

    const res = await editComment(api, aisha, his.id, "Changed")

    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ _tag: "CannotChangeComment" })
    expect(texts(await thread(api, aisha, karahi.id))).toEqual(["Tasty"])
  })

  it("an edit holds the same limits as a new Comment", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const karahi = await createPublished(api, aisha, "public")
    const mine = await commentOn(api, aisha, karahi.id, "Note")

    expect((await editComment(api, aisha, mine.id, "a".repeat(1001))).status).toBe(400)
    expect((await editComment(api, aisha, mine.id, "")).status).toBe(400)
  })

  it("an author deletes their Comment, and without replies it disappears", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const mine = await commentOn(api, bilal, karahi.id, "Oops")

    expect((await deleteComment(api, bilal, mine.id)).status).toBe(204)

    expect(await thread(api, aisha, karahi.id)).toEqual([])
    expect(await engagementOf(api, aisha, karahi.id)).toMatchObject({ commentCount: 0 })
    expect((await editComment(api, bilal, mine.id, "Back")).status).toBe(404)
  })

  it("a deleted Comment with replies shows a placeholder and keeps its replies", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const top = await commentOn(api, bilal, karahi.id, "How long to marinate?")
    await commentOn(api, aisha, karahi.id, "Overnight is best.", top.id)

    await deleteComment(api, bilal, top.id)

    expect(await thread(api, aisha, karahi.id)).toMatchObject([
      {
        deleted: true,
        author: null,
        text: null,
        canEdit: false,
        canDelete: false,
        replies: [{ text: "Overnight is best." }],
      },
    ])
  })

  it("a deleted reply disappears, and a deleted Comment whose replies are all gone disappears too", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const top = await commentOn(api, bilal, karahi.id, "Question")
    const reply = await commentOn(api, aisha, karahi.id, "Answer", top.id)

    await deleteComment(api, aisha, reply.id)
    expect(await thread(api, aisha, karahi.id)).toMatchObject([{ text: "Question", replies: [] }])

    await deleteComment(api, bilal, top.id)
    expect(await thread(api, aisha, karahi.id)).toEqual([])
  })

  it("the Recipe owner deletes any Comment on their Recipe", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const rude = await commentOn(api, bilal, karahi.id, "Rude words")

    const [asOwner] = await thread(api, aisha, karahi.id)
    expect(asOwner).toMatchObject({ canEdit: false, canDelete: true })

    expect((await deleteComment(api, aisha, rude.id)).status).toBe(204)
    expect(await thread(api, bilal, karahi.id)).toEqual([])
  })

  it("other Members can't delete someone else's Comment", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const sana = await api.signUpWithGoogle({ name: "Sana" })
    const karahi = await createPublished(api, aisha, "public")
    const his = await commentOn(api, bilal, karahi.id, "Nice")

    const [asStranger] = await thread(api, sana, karahi.id)
    expect(asStranger).toMatchObject({ canEdit: false, canDelete: false })
    const [asAuthor] = await thread(api, bilal, karahi.id)
    expect(asAuthor).toMatchObject({ canEdit: true, canDelete: true })

    const res = await deleteComment(api, sana, his.id)
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ _tag: "CannotChangeComment" })
    expect(texts(await thread(api, sana, karahi.id))).toEqual(["Nice"])
  })
})

describe("Comments when access changes", () => {
  it("a Member who loses access keeps their Comments, still shown to those who can see the Recipe", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const karahi = await createPublished(api, aisha, "public")
    const his = await commentOn(api, bilal, karahi.id, "Lovely")

    const narrowed = await publish(api, aisha, karahi, "private")

    expect((await comments(api, bilal, karahi.id)).status).toBe(404)
    expect((await editComment(api, bilal, his.id, "Changed")).status).toBe(404)
    expect((await deleteComment(api, bilal, his.id)).status).toBe(404)
    expect(texts(await thread(api, aisha, karahi.id))).toEqual(["Lovely"])

    await publish(api, aisha, await narrowed.json(), "public")
    expect(texts(await thread(api, bilal, karahi.id))).toEqual(["Lovely"])
  })

  it("a Comment from a stranger can't be reached through another Recipe", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await api.signUpWithGoogle({ name: "Bilal" })
    const secret = await createPublished(api, aisha, "private")
    const note = await commentOn(api, aisha, secret.id, "Secret note")

    expect((await editComment(api, bilal, note.id, "x")).status).toBe(404)
    expect((await deleteComment(api, bilal, note.id)).status).toBe(404)
    expect((await deleteComment(api, bilal, "no-such-comment")).status).toBe(404)
  })
})
