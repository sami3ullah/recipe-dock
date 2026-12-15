import { Effect, Layer } from "effect"

import { AuthSession, MemberId, NotSignedIn } from "@recipe-dock/domain"

import type { Env } from "../env.ts"
import { getAuth } from "./auth.ts"

/**
 * AuthSession on Better Auth. With the cookie cache off, every call reads the
 * session from D1, so signing out (or revoking sessions) takes effect on the
 * very next request.
 */
export const AuthSessionLive = (env: Env) =>
  Layer.succeed(AuthSession)(
    AuthSession.of({
      currentMemberId: (request) =>
        Effect.tryPromise(() =>
          // `request` lets Better Auth resolve the dynamic baseURL (host and protocol).
          getAuth(env).api.getSession({ headers: request.headers, request, asResponse: false }),
        ).pipe(
          Effect.orDie,
          Effect.flatMap((session) =>
            session === null
              ? Effect.fail(new NotSignedIn())
              : Effect.succeed(MemberId.make(session.user.id)),
          ),
        ),
    }),
  )
