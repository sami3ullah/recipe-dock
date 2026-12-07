import type { Effect, Option } from "effect"
import { Clock, Context } from "effect"

import type {
  MemberId,
  MemberNotFound,
  MemberProfile,
  NotSignedIn,
  ProfileChanges,
} from "./member.ts"
import type { Recipe, RecipeId, RecipePage, Tag, Visibility } from "./recipe.ts"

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
 * Reads and writes Recipes. Implemented with Drizzle on D1. It stores what
 * it is given: access, Publish Checks and state changes are decided by the
 * use cases in `recipes.ts`, never here.
 */
export class RecipeStore extends Context.Service<
  RecipeStore,
  {
    readonly insert: (recipe: Recipe) => Effect.Effect<void>
    readonly find: (id: RecipeId) => Effect.Effect<Option.Option<Recipe>>
    /**
     * Replaces the stored Recipe only if it is still at `baseVersion`, so two
     * devices can never silently overwrite each other.
     */
    readonly update: (recipe: Recipe, baseVersion: number) => Effect.Effect<"written" | "stale">
    /** The owner's Recipes, most recently edited first. */
    readonly listOwnedBy: (
      ownerId: MemberId,
      page: { readonly cursor: string | null; readonly limit: number },
    ) => Effect.Effect<RecipePage>
    /** Every Tag on the owner's own Recipes, Drafts included, each once. */
    readonly tagsUsedBy: (ownerId: MemberId) => Effect.Effect<ReadonlyArray<Tag>>
    /** The Visibility of the owner's most recently published Recipe, if any. */
    readonly lastUsedVisibility: (ownerId: MemberId) => Effect.Effect<Visibility | null>
  }
>()("recipe-dock/RecipeStore") {}

/** Where the browser PUTs a file, and the headers it must send. */
export interface PhotoUploadTarget {
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
}

export interface StoredPhoto {
  readonly contentType: string
  readonly size: number
}

/**
 * Photo storage. Implemented on R2: uploads go straight from the browser to
 * R2 with presigned URLs, never through the Worker.
 */
export class PhotoStore extends Context.Service<
  PhotoStore,
  {
    /** A presigned upload for `key` that only accepts exactly this type and size. */
    readonly uploadTarget: (key: string, file: StoredPhoto) => Effect.Effect<PhotoUploadTarget>
    readonly stat: (key: string) => Effect.Effect<Option.Option<StoredPhoto>>
    readonly read: (
      key: string,
    ) => Effect.Effect<Option.Option<StoredPhoto & { readonly body: ReadableStream<Uint8Array> }>>
    readonly remove: (keys: ReadonlyArray<string>) => Effect.Effect<void>
  }
>()("recipe-dock/PhotoStore") {}

/**
 * The Clock port. Every time-based rule reads time through Effect's `Clock`
 * (a `Context.Reference` with a live default), never `Date.now()`, so tests
 * can provide a controllable clock. Use `now` rather than reaching for Date.
 */
export const now: Effect.Effect<number> = Clock.currentTimeMillis
