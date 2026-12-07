import { env } from "cloudflare:workers"
import { describe, expect, it } from "vitest"

import { setup } from "./harness.ts"

const cookieFrom = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ")

const signIn = async (call: ReturnType<typeof setup>["call"], sub = crypto.randomUUID()) => {
  const res = await call("/api/auth/test/sign-in", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-test-signin-secret": env.TEST_SIGNIN_SECRET,
    },
    body: JSON.stringify({ sub, name: "Aisha", email: `${sub}@example.com` }),
  })
  expect(res.status).toBe(200)
  return cookieFrom(res)
}

describe("Sessions (real Better Auth sessions in D1)", () => {
  it("a signed-in Member's session cookie lets them use the API", async () => {
    const { call } = setup({ sessions: "real" })
    const cookie = await signIn(call)

    const res = await call("/api/me", { headers: { cookie } })

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ displayName: "Aisha" })
  })

  it("signing out ends the session at once", async () => {
    const { call } = setup({ sessions: "real" })
    const cookie = await signIn(call)

    const out = await call("/api/auth/sign-out", {
      method: "POST",
      headers: { cookie, origin: "http://localhost" },
    })
    expect(out.status).toBe(200)

    const res = await call("/api/me", { headers: { cookie } })
    expect(res.status).toBe(401)
  })

  it("signing out on one device ends the Member's sessions on every device", async () => {
    const { call } = setup({ sessions: "real" })
    const sub = crypto.randomUUID()
    const tablet = await signIn(call, sub)
    const phone = await signIn(call, sub)

    const revoke = await call("/api/auth/revoke-sessions", {
      method: "POST",
      headers: { cookie: tablet, origin: "http://localhost", "content-type": "application/json" },
      body: "{}",
    })
    expect(revoke.status).toBe(200)

    expect((await call("/api/me", { headers: { cookie: phone } })).status).toBe(401)
    expect((await call("/api/me", { headers: { cookie: tablet } })).status).toBe(401)
  })

  it("API responses are never cached", async () => {
    const { call } = setup({ sessions: "real" })

    const res = await call("/api/me")

    expect(res.headers.get("cache-control")).toBe("private, no-store")
  })
})

describe("Test-only sign-in", () => {
  it("answers 404 to a wrong secret", async () => {
    const { call } = setup()

    const res = await call("/api/auth/test/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-signin-secret": "wrong" },
      body: JSON.stringify({ sub: "s", name: "Mallory", email: "m@example.com" }),
    })

    expect(res.status).toBe(404)
  })

  it("does not exist on prod", async () => {
    const { call } = setup({ env: { ...env, STAGE: "prod" } })

    const res = await call("/api/auth/test/sign-in", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-test-signin-secret": env.TEST_SIGNIN_SECRET,
      },
      body: JSON.stringify({ sub: "s", name: "Mallory", email: "m@example.com" }),
    })

    expect(res.status).toBe(404)
  })
})
