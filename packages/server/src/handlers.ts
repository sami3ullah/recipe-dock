import type { Context } from "effect"
import { Effect, Layer } from "effect"
import { HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import type {
  GroupStore,
  ImportQueue,
  ImportStore,
  MemberAccountState,
  NotificationStore,
  PhotoStore,
  RecipeFilterScope,
  RecipeStore,
  TeaserCache,
} from "@recipe-dock/domain"
import {
  accountEraseAt,
  AccountPendingDeletion,
  AccountSuspended,
  AuthSession,
  confirmCoverPhoto,
  confirmRecipeOriginal,
  coverPhotoFile,
  createDraft,
  createGroup,
  deleteGroup,
  deleteRecipe,
  deleteRecipeForever,
  GroupId,
  GroupNotAvailable,
  groupRecipes,
  joinGroup,
  leaveGroup,
  linkableRecipes,
  linksToShare,
  listFilteredRecipes,
  makeAdmin,
  MemberId,
  MemberNotFound,
  memberRecipes,
  MemberStore,
  myGroups,
  myRecipes,
  now,
  parseFiltersFromSearchParams,
  publicCoverPhotoFile,
  publicFeed,
  publishRecipe,
  recentlyDeleted,
  removeGroupRecipe,
  removeMember,
  requestAccountDeletion,
  requestCoverUpload,
  resetInvite,
  resolveMarkedSpot,
  restoreRecipe,
  saveRecipe,
  searchRecipes,
  searchSuggestions,
  suspensionRemoveAt,
  tagSuggestions,
  unpublishRecipe,
  updateGroup,
  viewGroup,
  viewInvite,
  viewMemberProfile,
  viewRecipe,
} from "@recipe-dock/domain"

import {
  Api,
  Authentication,
  AuthenticationAllowPendingDeletion,
  AuthenticationAllowSuspended,
  CurrentMember,
} from "./api.ts"
import { makeMemberRunner } from "./member-runner.ts"
import { AccountRestoreHandlers, DataExportsHandlers } from "./account/account-handlers.ts"
import { EngagementHandlers } from "./engagement/engagement-handlers.ts"
import { ModerationHandlers } from "./moderation/moderation-handlers.ts"
import { ImportsHandlers } from "./imports/import-handlers.ts"
import { NotificationsHandlers } from "./notifications/notification-handlers.ts"
import { QuickFiltersHandlers } from "./recipes/quick-filter-handlers.ts"

const checkNotPendingDeletion = (
  state: MemberAccountState | null,
): Effect.Effect<void, AccountPendingDeletion> =>
  state !== null && state.deletionScheduledAt !== null
    ? Effect.fail(
        new AccountPendingDeletion({
          deletionScheduledAt: state.deletionScheduledAt,
          eraseAt: accountEraseAt(state.deletionScheduledAt),
        }),
      )
    : Effect.void

const checkNotSuspended = (
  state: MemberAccountState | null,
): Effect.Effect<void, AccountSuspended> =>
  state !== null && state.suspendedAt !== null
    ? Effect.fail(
        new AccountSuspended({
          reason: state.suspensionReason ?? "Account suspended",
          suspendedAt: state.suspendedAt,
          removeAt: suspensionRemoveAt(state.suspendedAt),
        }),
      )
    : Effect.void

const authenticateMember = <E>(
  auth: Context.Service.Shape<typeof AuthSession>,
  members: Context.Service.Shape<typeof MemberStore>,
  checkState: (state: MemberAccountState | null) => Effect.Effect<void, E>,
) =>
  Effect.gen(function* () {
    const { source } = yield* HttpServerRequest.HttpServerRequest
    // Under HttpRouter.toWebHandler the source is always the Worker's Request.
    if (!(source instanceof Request)) return yield* Effect.die("expected a web Request")
    const memberId = yield* auth.currentMemberId(source)
    const state = yield* members
      .accountState(memberId)
      .pipe(Effect.catchTag("MemberNotFound", () => Effect.succeed(null)))
    yield* checkState(state)
    return memberId
  })

const AuthenticationLive = Layer.effect(
  Authentication,
  Effect.gen(function* () {
    const auth = yield* AuthSession
    const members = yield* MemberStore
    return Authentication.of((httpEffect) =>
      Effect.flatMap(
        authenticateMember(auth, members, (state) =>
          checkNotPendingDeletion(state).pipe(Effect.andThen(() => checkNotSuspended(state))),
        ),
        (memberId) => Effect.provideService(httpEffect, CurrentMember, memberId),
      ),
    )
  }),
)

const AuthenticationAllowSuspendedLive = Layer.effect(
  AuthenticationAllowSuspended,
  Effect.gen(function* () {
    const auth = yield* AuthSession
    const members = yield* MemberStore
    return AuthenticationAllowSuspended.of((httpEffect) =>
      Effect.flatMap(authenticateMember(auth, members, checkNotPendingDeletion), (memberId) =>
        Effect.provideService(httpEffect, CurrentMember, memberId),
      ),
    )
  }),
)

const AuthenticationAllowPendingDeletionLive = Layer.effect(
  AuthenticationAllowPendingDeletion,
  Effect.gen(function* () {
    const auth = yield* AuthSession
    const members = yield* MemberStore
    return AuthenticationAllowPendingDeletion.of((httpEffect) =>
      Effect.flatMap(authenticateMember(auth, members, checkNotSuspended), (memberId) =>
        Effect.provideService(httpEffect, CurrentMember, memberId),
      ),
    )
  }),
)

const SystemHandlers = HttpApiBuilder.group(Api, "system", (handlers) =>
  handlers.handle("health", () => Effect.map(now, (time) => ({ status: "ok" as const, time }))),
)

const MembersHandlers = HttpApiBuilder.group(
  Api,
  "members",
  Effect.fn(function* (handlers) {
    const members = yield* MemberStore
    const asMember = yield* memberRunner
    return handlers
      .handle("me", () =>
        Effect.gen(function* () {
          const memberId = yield* CurrentMember
          // A session whose Member is gone is not a usable sign-in.
          return yield* members.profile(memberId).pipe(Effect.orDie)
        }),
      )
      .handle("updateMe", ({ payload }) =>
        Effect.gen(function* () {
          const memberId = yield* CurrentMember
          return yield* members.updateProfile(memberId, payload).pipe(Effect.orDie)
        }),
      )
      .handle("deleteAccount", ({ payload }) =>
        asMember((member) => requestAccountDeletion(member, payload.confirmation)),
      )
      .handle("profile", ({ params }) => asMember(() => viewMemberProfile(params.memberId)))
      .handle("recipes", ({ params, query }) =>
        asMember((member) =>
          memberRecipes(member, params.memberId, query.cursor ?? null, query.totalTime ?? null),
        ),
      )
  }),
)

/** The stores the use cases read from context. */
type Stores =
  | RecipeStore
  | MemberStore
  | GroupStore
  | PhotoStore
  | TeaserCache
  | NotificationStore
  | ImportStore
  | ImportQueue

const memberRunner = makeMemberRunner<Stores>()

const parsePositiveInt = (
  raw: string | null | undefined,
  fallback: number,
  max: number,
): number => {
  if (!raw) return fallback
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed) || parsed < 1) return fallback
  return Math.min(parsed, max)
}

const assertNever = (value: never): never => {
  throw new Error(`Unhandled scope: ${String(value)}`)
}

const parseScope = (
  scope: RecipeFilterScope["kind"] | undefined,
  searchParams: URLSearchParams,
): Effect.Effect<RecipeFilterScope, GroupNotAvailable | MemberNotFound> => {
  const kind = scope ?? "accessible"
  switch (kind) {
    case "accessible":
      return Effect.succeed({ kind: "accessible" })
    case "favorites":
      return Effect.succeed({ kind: "favorites" })
    case "public":
      return Effect.succeed({ kind: "public" })
    case "group": {
      const groupId = searchParams.get("groupId")?.trim()
      if (!groupId) return Effect.fail(new GroupNotAvailable())
      return Effect.succeed({ kind: "group", groupId: GroupId.make(groupId) })
    }
    case "member": {
      const memberId = searchParams.get("memberId")?.trim()
      if (!memberId) return Effect.fail(new MemberNotFound({ id: MemberId.make("") }))
      return Effect.succeed({ kind: "member", memberId: MemberId.make(memberId) })
    }
  }
  return assertNever(kind)
}

const RecipesHandlers = HttpApiBuilder.group(
  Api,
  "recipes",
  Effect.fn(function* (handlers) {
    const asMember = yield* memberRunner
    return handlers
      .handle("list", ({ query }) =>
        Effect.gen(function* () {
          const { source } = yield* HttpServerRequest.HttpServerRequest
          const searchParams =
            source instanceof Request ? new URL(source.url).searchParams : new URLSearchParams()
          const filters = parseFiltersFromSearchParams(searchParams)
          const page = parsePositiveInt(searchParams.get("page"), 1, 1000)
          const pageSize = parsePositiveInt(searchParams.get("pageSize"), 24, 100)
          return yield* asMember((member) =>
            Effect.gen(function* () {
              const scope = yield* parseScope(query.scope, searchParams)
              return yield* listFilteredRecipes(member, filters, { page, pageSize }, scope)
            }),
          )
        }),
      )
      .handle("myRecipes", ({ query }) =>
        asMember((member) => myRecipes(member, query.cursor ?? null, query.totalTime ?? null)),
      )
      .handle("publicFeed", ({ query }) =>
        asMember(() => publicFeed(query.cursor ?? null, query.totalTime ?? null)),
      )
      .handle("linkable", ({ query }) =>
        asMember((member) => linkableRecipes(member, query.q ?? "", query.cursor ?? null)),
      )
      .handle("myTags", () => asMember(tagSuggestions))
      .handle("create", ({ payload }) => asMember((member) => createDraft(member, payload)))
      .handle("get", ({ params }) => asMember((member) => viewRecipe(member, params.recipeId)))
      .handle("save", ({ params, payload }) =>
        asMember((member) =>
          saveRecipe(
            member,
            params.recipeId,
            payload.baseVersion,
            payload.content,
            payload.resolvedSpotIds,
          ),
        ),
      )
      .handle("confirmOriginal", ({ params }) =>
        asMember((member) => confirmRecipeOriginal(member, params.recipeId)),
      )
      .handle("resolveSpot", ({ params }) =>
        asMember((member) => resolveMarkedSpot(member, params.recipeId, params.spotId)),
      )
      .handle("publish", ({ params, payload }) =>
        asMember((member) =>
          publishRecipe(
            member,
            params.recipeId,
            payload.baseVersion,
            payload.visibility,
            payload.groupIds,
          ),
        ),
      )
      .handle("unpublish", ({ params }) =>
        asMember((member) => unpublishRecipe(member, params.recipeId)),
      )
      .handle("delete", ({ params }) => asMember((member) => deleteRecipe(member, params.recipeId)))
      .handle("restore", ({ params }) =>
        asMember((member) => restoreRecipe(member, params.recipeId)),
      )
      .handle("recentlyDeleted", () => asMember((member) => recentlyDeleted(member)))
      .handle("deleteForever", ({ params }) =>
        asMember((member) => deleteRecipeForever(member, params.recipeId)),
      )
      .handle("linksToShare", ({ params }) =>
        asMember((member) => linksToShare(member, params.recipeId)),
      )
      .handle("coverPhoto", ({ params }) =>
        asMember((member) =>
          coverPhotoFile(member, params.recipeId, params.photoId, params.copy),
        ).pipe(
          Effect.map((file) =>
            HttpServerResponse.fromWeb(
              new Response(file.body, {
                headers: {
                  "content-type": file.contentType,
                  "content-length": String(file.size),
                  // A photo id never changes what it shows.
                  "cache-control": "private, max-age=31536000, immutable",
                },
              }),
            ),
          ),
        ),
      )
  }),
)

const PhotosHandlers = HttpApiBuilder.group(
  Api,
  "photos",
  Effect.fn(function* (handlers) {
    const asMember = yield* memberRunner
    return handlers
      .handle("requestCoverUpload", ({ payload }) =>
        asMember((member) => requestCoverUpload(member, payload)),
      )
      .handle("confirmCover", ({ params }) =>
        asMember((member) => confirmCoverPhoto(member, params.photoId)),
      )
  }),
)

const GroupsHandlers = HttpApiBuilder.group(
  Api,
  "groups",
  Effect.fn(function* (handlers) {
    const asMember = yield* memberRunner
    return handlers
      .handle("myGroups", () => asMember((member) => myGroups(member)))
      .handle("create", ({ payload }) => asMember((member) => createGroup(member, payload)))
      .handle("get", ({ params }) => asMember((member) => viewGroup(member, params.groupId)))
      .handle("recipes", ({ params, query }) =>
        asMember((member) =>
          groupRecipes(member, params.groupId, query.cursor ?? null, query.totalTime ?? null),
        ),
      )
      .handle("update", ({ params, payload }) =>
        asMember((member) => updateGroup(member, params.groupId, payload)),
      )
      .handle("delete", ({ params, payload }) =>
        asMember((member) => deleteGroup(member, params.groupId, payload.name)),
      )
      .handle("leave", ({ params }) => asMember((member) => leaveGroup(member, params.groupId)))
      .handle("removeMember", ({ params, payload }) =>
        asMember((member) => removeMember(member, params.groupId, params.memberId, payload)),
      )
      .handle("makeAdmin", ({ params }) =>
        asMember((member) => makeAdmin(member, params.groupId, params.memberId)),
      )
      .handle("resetInvite", ({ params }) =>
        asMember((member) => resetInvite(member, params.groupId)),
      )
      .handle("removeRecipe", ({ params }) =>
        asMember((member) => removeGroupRecipe(member, params.groupId, params.recipeId)),
      )
      .handle("join", ({ params }) => asMember((member) => joinGroup(member, params.inviteToken)))
  }),
)

const InvitesHandlers = HttpApiBuilder.group(
  Api,
  "invites",
  Effect.fn(function* (handlers) {
    const ports = yield* Effect.context<Stores>()
    return handlers.handle("get", ({ params }) =>
      Effect.provideContext(viewInvite(params.inviteToken), ports),
    )
  }),
)

const PublicHandlers = HttpApiBuilder.group(
  Api,
  "public",
  Effect.fn(function* (handlers) {
    const ports = yield* Effect.context<Stores>()
    return handlers.handle("coverPhoto", ({ params }) =>
      Effect.provideContext(
        publicCoverPhotoFile(params.recipeId, params.photoId, params.copy),
        ports,
      ).pipe(
        Effect.map((file) =>
          HttpServerResponse.fromWeb(
            new Response(file.body, {
              headers: {
                "content-type": file.contentType,
                "content-length": String(file.size),
                "cache-control": "public, max-age=0, must-revalidate, s-maxage=3600",
              },
            }),
          ),
        ),
      ),
    )
  }),
)

const SearchHandlers = HttpApiBuilder.group(
  Api,
  "search",
  Effect.fn(function* (handlers) {
    const asMember = yield* memberRunner
    return handlers
      .handle("recipes", ({ query }) =>
        asMember((member) =>
          searchRecipes(member, {
            query: query.q ?? "",
            groupId: query.groupId ?? null,
            totalTime: query.totalTime ?? null,
            cursor: query.cursor ?? null,
          }),
        ),
      )
      .handle("suggestions", ({ query }) =>
        asMember((member) =>
          searchSuggestions(member, {
            query: query.q ?? "",
            groupId: query.groupId ?? null,
            totalTime: query.totalTime ?? null,
          }),
        ),
      )
  }),
)

/** The whole `/api/*` HttpApi, still needing its ports. */
export const ApiLive = HttpApiBuilder.layer(Api).pipe(
  Layer.provide([
    SystemHandlers,
    MembersHandlers,
    RecipesHandlers,
    QuickFiltersHandlers,
    SearchHandlers,
    PhotosHandlers,
    EngagementHandlers,
    GroupsHandlers,
    InvitesHandlers,
    PublicHandlers,
    NotificationsHandlers,
    ModerationHandlers,
    ImportsHandlers,
    DataExportsHandlers,
    AccountRestoreHandlers,
  ]),
  Layer.provide(AuthenticationLive),
  Layer.provide(AuthenticationAllowSuspendedLive),
  Layer.provide(AuthenticationAllowPendingDeletionLive),
  Layer.provide(HttpServer.layerServices),
)
