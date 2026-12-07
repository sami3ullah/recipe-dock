import { describe, expect, it } from "vitest"

import { setup } from "./harness.ts"

const json = (body: unknown): RequestInit => ({
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
})

describe("Editing the display name", () => {
  it("a Member renames themselves and sees the new name as their profile", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ displayName: "Nani" }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ displayName: "Nani" })
    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({
      displayName: "Nani",
    })
  })

  it("is trimmed", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ displayName: "  Aisha  " }),
    })

    expect(await res.json()).toMatchObject({ displayName: "Aisha" })
  })

  it.each([
    ["empty", ""],
    ["only spaces", "   "],
    ["41 characters", "a".repeat(41)],
  ])("is refused when %s", async (_, displayName) => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", { as: member, method: "PATCH", ...json({ displayName }) })

    expect(res.status).toBe(400)
    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({
      displayName: "Aisha Khan",
    })
  })

  it("may be 40 characters, not counting surrounding spaces", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ displayName: ` ${"a".repeat(40)} ` }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ displayName: "a".repeat(40) })
  })

  it("does not have to be unique", async () => {
    const { signUpWithGoogle, call } = setup()
    const aisha = await signUpWithGoogle({ name: "Aisha Khan" })
    const bilal = await signUpWithGoogle({ name: "Bilal" })

    await call("/api/me", { as: aisha, method: "PATCH", ...json({ displayName: "Nani" }) })
    const res = await call("/api/me", {
      as: bilal,
      method: "PATCH",
      ...json({ displayName: "Nani" }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ displayName: "Nani" })
  })

  it("follows Google until the Member edits it", async () => {
    const { signUpWithGoogle, call } = setup()
    const sub = crypto.randomUUID()
    const member = await signUpWithGoogle({ sub, name: "Aisha Khan" })

    await signUpWithGoogle({ sub, name: "Aisha K." })

    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({
      displayName: "Aisha K.",
    })
  })

  it("is never overwritten by Google once the Member has edited it", async () => {
    const { signUpWithGoogle, call } = setup()
    const sub = crypto.randomUUID()
    const member = await signUpWithGoogle({ sub, name: "Aisha Khan" })
    await call("/api/me", { as: member, method: "PATCH", ...json({ displayName: "Nani" }) })

    await signUpWithGoogle({
      sub,
      name: "Aisha K.",
      image: "https://lh3.googleusercontent.com/a/new",
    })

    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({
      displayName: "Nani",
      // The avatar still follows Google.
      avatarUrl: "https://lh3.googleusercontent.com/a/new",
    })
  })
})

describe("Country", () => {
  it("is empty until the Member picks one", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    expect(await (await call("/api/me", { as: member })).json()).toMatchObject({ country: null })
  })

  it("a Member picks a country from the list, and can remove it again", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const picked = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ country: "PK" }),
    })
    expect(await picked.json()).toMatchObject({ country: "PK", displayName: "Aisha Khan" })

    const removed = await call("/api/me", {
      as: member,
      method: "PATCH",
      ...json({ country: null }),
    })
    expect(await removed.json()).toMatchObject({ country: null })
  })

  it("changing the country keeps an edited display name", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })
    await call("/api/me", { as: member, method: "PATCH", ...json({ displayName: "Nani" }) })

    const res = await call("/api/me", { as: member, method: "PATCH", ...json({ country: "GB" }) })

    expect(await res.json()).toMatchObject({ displayName: "Nani", country: "GB" })
  })

  it.each([
    ["not on the list", "XX"],
    ["a name instead of a code", "Pakistan"],
  ])("is refused when %s", async (_, country) => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call("/api/me", { as: member, method: "PATCH", ...json({ country }) })

    expect(res.status).toBe(400)
  })
})

describe("Editing a profile", () => {
  it("needs a signed-in Member", async () => {
    const { call } = setup()

    const res = await call("/api/me", { method: "PATCH", ...json({ displayName: "Mallory" }) })

    expect(res.status).toBe(401)
  })
})

describe("Member Profile", () => {
  it("shows another Member's name, avatar and country, never their email", async () => {
    const { signUpWithGoogle, call } = setup()
    const aisha = await signUpWithGoogle({
      name: "Aisha Khan",
      email: "aisha@example.com",
      image: "https://lh3.googleusercontent.com/a/aisha",
    })
    const bilal = await signUpWithGoogle({ name: "Bilal" })
    await call("/api/me", {
      as: aisha,
      method: "PATCH",
      ...json({ displayName: "Nani", country: "PK" }),
    })

    const res = await call(`/api/members/${aisha}`, { as: bilal })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      id: aisha,
      displayName: "Nani",
      avatarUrl: "https://lh3.googleusercontent.com/a/aisha",
      country: "PK",
    })
  })

  it("is not found for a Member who does not exist", async () => {
    const { signUpWithGoogle, call } = setup()
    const bilal = await signUpWithGoogle({ name: "Bilal" })

    const res = await call("/api/members/nobody", { as: bilal })

    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ _tag: "MemberNotFound" })
  })

  it("needs a signed-in Member", async () => {
    const { signUpWithGoogle, call } = setup()
    const aisha = await signUpWithGoogle({ name: "Aisha Khan" })

    const res = await call(`/api/members/${aisha}`)

    expect(res.status).toBe(401)
  })
})
