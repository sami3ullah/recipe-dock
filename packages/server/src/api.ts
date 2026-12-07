/**
 * The `/api/*` contract. No handlers and nothing Cloudflare-specific here, so
 * the browser's `api` client can `import type` it without pulling in server
 * code. Better Auth owns `/api/auth/*` and is routed before this API.
 */
import { Context, Schema } from "effect"
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
  HttpApiSchema,
} from "effect/http-api"

import type { MemberId } from "@recipe-dock/domain"
import { MemberProfile, NotSignedIn } from "@recipe-dock/domain"

export class CurrentMember extends Context.Service<CurrentMember, MemberId>()(
  "recipe-dock/CurrentMember",
) {}

export const NotSignedInError = NotSignedIn.pipe(HttpApiSchema.status(401))

export class Authentication extends HttpApiMiddleware.Service<
  Authentication,
  { provides: CurrentMember }
>()("recipe-dock/Authentication", { error: NotSignedInError }) {}

export class SystemGroup extends HttpApiGroup.make("system").add(
  HttpApiEndpoint.get("health", "/health", {
    success: Schema.Struct({ status: Schema.Literal("ok"), time: Schema.Number }),
  }),
) {}

export class MembersGroup extends HttpApiGroup.make("members")
  .add(HttpApiEndpoint.get("me", "/me", { success: MemberProfile }))
  .middleware(Authentication) {}

export class Api extends HttpApi.make("recipe-dock")
  .add(SystemGroup)
  .add(MembersGroup)
  .prefix("/api") {}
