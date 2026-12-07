import type { Effect } from "effect"
import { Clock, Context } from "effect"

import type {
  MemberId,
  MemberNotFound,
  MemberProfile,
  NotSignedIn,
  ProfileChanges,
} from "./member.ts"

/**
 * Who is making this request. Implemented by packages/server with Better Auth
 * (sessions in D1, checked on every request). Tests swap in a fake.
 */
export class AuthSession extends Context.Service<
  AuthSession,
  {
    readonly currentMemberId: (request: Request) => Effect.Effect<MemberId, NotSignedIn>
  }
>()("recipe-dock/AuthSession") {}

/** Reads and writes Members. Implemented with Drizzle on D1. */
export class MemberStore extends Context.Service<
  MemberStore,
  {
    readonly profile: (id: MemberId) => Effect.Effect<MemberProfile, MemberNotFound>
    /** Applies a Member's own changes. A display name set here outlives every Google sign-in. */
    readonly updateProfile: (
      id: MemberId,
      changes: ProfileChanges,
    ) => Effect.Effect<MemberProfile, MemberNotFound>
  }
>()("recipe-dock/MemberStore") {}

/**
 * The Clock port. Every time-based rule reads time through Effect's `Clock`
 * (a `Context.Reference` with a live default), never `Date.now()`, so tests
 * can provide a controllable clock. Use `now` rather than reaching for Date.
 */
export const now: Effect.Effect<number> = Clock.currentTimeMillis
