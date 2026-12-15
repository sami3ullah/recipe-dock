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
  createMessageBatch,
  createScheduledController,
  waitOnExecutionContext,
} from "cloudflare:test"
import { env } from "cloudflare:workers"
import type { Duration } from "effect"
import { Clock, Effect, Layer, Scope } from "effect"
import { TestClock } from "effect/testing"

import {
  type AiBudgetExhausted,
  AiReader,
  type AiReadFailed,
  type AiReadInput,
  AuthSession,
  MemberId,
  NotSignedIn,
} from "@recipe-dock/domain"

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

export type FakeAiHandler = (
  input: AiReadInput,
) => Effect.Effect<string, AiBudgetExhausted | AiReadFailed>

interface SetupOptions {
  readonly sessions?: "fake" | "real"
  readonly env?: Env
  readonly aiReader?: FakeAiHandler
}

export interface QueuedMessage {
  readonly body: unknown
  readonly delaySeconds?: number
}

const defaultFakeAi: FakeAiHandler = () =>
  Effect.succeed(
    JSON.stringify({
      isRecipe: true,
      recipes: [
        {
          title: "Simple Toast",
          description: null,
          yieldCount: 1,
          yieldNoun: "serving",
          totalTimeMinutes: 5,
          ingredients: [
            {
              section: null,
              name: "bread",
              originalName: null,
              englishName: null,
              quantity: "2",
              unit: "slice",
              note: null,
              optional: false,
            },
          ],
          steps: [{ text: "Toast the bread until golden.", ingredientIndices: [0] }],
          tips: [],
          suggestedTags: ["quick"],
        },
      ],
    }),
  )

export const setup = ({
  sessions = "fake",
  env: baseBindings = env,
  aiReader = defaultFakeAi,
}: SetupOptions = {}) => {
  const clock = makeClock()
  const queued: Array<QueuedMessage> = []
  const fakeQueue: Queue = {
    metrics: async () => ({ backlogCount: queued.length, backlogBytes: 0, delayedCount: 0 }),
    send: async (body, options) => {
      queued.push(
        options?.delaySeconds === undefined
          ? { body }
          : { body, delaySeconds: options.delaySeconds },
      )
      return { metadata: { metrics: { backlogCount: queued.length, backlogBytes: 0 } } }
    },
    sendBatch: async () => ({
      metadata: { metrics: { backlogCount: queued.length, backlogBytes: 0 } },
    }),
  }

  const bindings: Env =
    baseBindings.IMPORT_QUEUE === undefined
      ? { ...baseBindings, IMPORT_QUEUE: fakeQueue }
      : baseBindings

  const FakeAiReader = Layer.succeed(AiReader, AiReader.of({ read: aiReader }))

  const worker = makeWorker((e) =>
    Layer.mergeAll(
      sessions === "real" ? AuthSessionLive(e) : FakeAuthSession,
      FakeAiReader,
      clock.layer,
    ),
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

  /** Delivers one wave of queued Import messages through `worker.queue`. */
  const drainImportQueue = async () => {
    const wave = queued.splice(0, queued.length)
    if (wave.length === 0) return 0
    const batch = createMessageBatch(
      "import-queue",
      wave.map((msg, idx) => ({
        id: `msg-${idx}-${crypto.randomUUID()}`,
        timestamp: new Date(),
        body: msg.body,
        attempts: 1,
      })),
    )
    const ctx = createExecutionContext()
    await worker.queue(batch, bindings, ctx)
    await waitOnExecutionContext(ctx)
    return wave.length
  }

  return { call, clock, drainImportQueue, queued, runDailyCleanup, signUpWithGoogle, worker }
}
