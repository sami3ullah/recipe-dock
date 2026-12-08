/**
 * The API test harness (Seam 1). Every API test builds the real Worker with
 * `setup()`, which swaps only the ports that must be controlled:
 *
 * - AuthSession: act as any Member with `call(path, { as: memberId })`.
 * - Clock: `clock.setTime(ms)` / `clock.adjust("30 days")` between requests.
 *
 * `setup({ sessions: "real" })` keeps the production AuthSession (Better Auth
 * sessions in D1) for tests about signing in and out. `setup({ env })`
 * overrides bindings, e.g. `STAGE: "prod"`.
 *
 * `runDailyCleanup()` invokes the Worker's `scheduled` handler directly.
 *
 * D1 and R2 are the real local bindings from the Workers Vitest plugin, with
 * the same drizzle-kit migrations that deploy applies.
 */
import {
  createExecutionContext,
  createScheduledController,
  waitOnExecutionContext,
} from "cloudflare:test"
import { env } from "cloudflare:workers"
import type { Duration } from "effect"
import { Clock, Effect, Layer, Scope } from "effect"
import { TestClock } from "effect/testing"

import { AuthSession, MemberId, NotSignedIn } from "@recipe-dock/domain"

import { AuthSessionLive } from "../src/auth/auth-session-live.ts"
import type { Env } from "../src/env.ts"
import { makeWorker } from "../src/worker.ts"

const MEMBER_HEADER = "x-test-member-id"

/** Acts as whichever Member the request names in a test-only header. */
const FakeAuthSession = Layer.succeed(AuthSession)(
  AuthSession.of({
    currentMemberId: (request) => {
      const id = request.headers.get(MEMBER_HEADER)
      return id === null ? Effect.fail(new NotSignedIn()) : Effect.succeed(MemberId.make(id))
    },
  }),
)

const makeClock = () => {
  const testClock = Effect.runSync(
    TestClock.make().pipe(Scope.provide(Effect.runSync(Scope.make()))),
  )
  return {
    layer: Layer.succeed(Clock.Clock)(testClock),
    setTime: (ms: number) => Effect.runPromise(testClock.setTime(ms)),
    adjust: (duration: Duration.Input) => Effect.runPromise(testClock.adjust(duration)),
  }
}

type CallInit = RequestInit & { readonly as?: string }

interface SetupOptions {
  readonly sessions?: "fake" | "real"
  readonly env?: Env
}

export const setup = ({ sessions = "fake", env: bindings = env }: SetupOptions = {}) => {
  const clock = makeClock()
  const worker = makeWorker((e) =>
    Layer.mergeAll(sessions === "real" ? AuthSessionLive(e) : FakeAuthSession, clock.layer),
  )

  const call = async (path: string, { as, ...init }: CallInit = {}) => {
    const headers = new Headers(init.headers)
    if (as !== undefined) headers.set(MEMBER_HEADER, as)
    const ctx = createExecutionContext()
    const res = await worker.fetch(
      new Request(`http://localhost${path}`, { ...init, headers }),
      bindings,
      ctx,
    )
    await waitOnExecutionContext(ctx)
    return res
  }

  /**
   * Creates a Member the way Google sign-in does (identified by Google `sub`),
   * through the real Better Auth test sign-in endpoint. Returns the MemberId.
   */
  const signUpWithGoogle = async (profile: {
    readonly name: string
    readonly sub?: string
    readonly email?: string
    readonly image?: string
  }): Promise<string> => {
    const sub = profile.sub ?? crypto.randomUUID()
    const res = await call("/api/auth/test/sign-in", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-test-signin-secret": env.TEST_SIGNIN_SECRET,
      },
      body: JSON.stringify({ email: `${sub}@example.com`, ...profile, sub }),
    })
    if (!res.ok) throw new Error(`test sign-in failed: ${res.status} ${await res.text()}`)
    const { memberId } = await res.json<{ memberId: string }>()
    return memberId
  }

  /** Runs the daily scheduled job, as the Cron Trigger does, at the test clock's time. */
  const runDailyCleanup = async () => {
    const ctx = createExecutionContext()
    await worker.scheduled(createScheduledController({ cron: "0 3 * * *" }), bindings, ctx)
    await waitOnExecutionContext(ctx)
  }

  return { call, clock, runDailyCleanup, signUpWithGoogle, worker }
}
