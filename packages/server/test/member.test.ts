import { describe, expect, it } from "vitest"

import { setup } from "./harness.ts"

describe("Signed-in Member", () => {
  it("sees their Google name and avatar as their profile", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({
      name: "Aisha Khan",
      image: "https://lh3.googleusercontent.com/a/aisha",
    })

    const res = await call("/api/me", { as: member })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      id: member,
      displayName: "Aisha Khan",
      avatarUrl: "https://lh3.googleusercontent.com/a/aisha",
      country: null,
    })
  })

  it("has no avatar when Google has no photo", async () => {
    const { signUpWithGoogle, call } = setup()
    const member = await signUpWithGoogle({ name: "Bilal" })

    const res = await call("/api/me", { as: member })

    expect(await res.json()).toMatchObject({ avatarUrl: null })
  })
})

describe("Logged-out visitor", () => {
  it("is refused by the API", async () => {
    const { call } = setup()

    const res = await call("/api/me")

    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ _tag: "NotSignedIn" })
  })
})

describe("Clock", () => {
  it("the API reads time from the controllable Clock", async () => {
    const { call, clock } = setup()
    await clock.setTime(Date.UTC(2027, 0, 1))
    await clock.adjust("31 days")

    const res = await call("/api/health")

    expect(await res.json()).toEqual({ status: "ok", time: Date.UTC(2027, 1, 1) })
  })
})
