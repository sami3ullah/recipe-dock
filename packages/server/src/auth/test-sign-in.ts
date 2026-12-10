import type { BetterAuthPlugin } from "better-auth"
import { APIError, createAuthEndpoint } from "better-auth/api"
import { setSessionCookie } from "better-auth/cookies"
import * as z from "zod"

const encoder = new TextEncoder()

const sameSecret = (given: string, expected: string) => {
  const a = encoder.encode(given)
  const b = encoder.encode(expected)
  return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b)
}

/**
 * Test-only sign-in for Playwright and Previews, where real Google sign-in
 * cannot run. It signs a Member in exactly as Google would (identified by
 * Google `sub`) and sets the real session cookie, so everything after it is
 * the production path.
 *
 * Registered only when the stage is not prod AND `TEST_SIGNIN_SECRET` is set,
 * and answers 404 to a wrong secret.
 */
export const testSignIn = (secret: string) =>
  ({
    id: "test-sign-in",
    endpoints: {
      testSignIn: createAuthEndpoint(
        "/test/sign-in",
        {
          method: "POST",
          body: z.object({
            sub: z.string().min(1),
            name: z.string().min(1),
            email: z.email(),
            image: z.url().optional(),
          }),
        },
        async (ctx) => {
          if (!sameSecret(ctx.headers?.get("x-test-signin-secret") ?? "", secret)) {
            throw new APIError("NOT_FOUND")
          }
          const adapter = ctx.context.internalAdapter
          const { sub, name, email, image } = ctx.body
          const owner = await adapter.findAccountOwnerByKey({
            providerId: "google",
            accountId: sub,
          })
          // Like Google with `overrideUserInfoOnSignIn`: name and photo follow
          // Google on every sign-in.
          const user =
            owner?.kind === "owned"
              ? await adapter.updateUser(owner.user.id, { name, image: image ?? null })
              : (
                  await adapter.createOAuthUser(
                    { name, email: email.toLowerCase(), emailVerified: true, image: image ?? null },
                    { providerId: "google", accountId: sub },
                  )
                ).user
          const session = await adapter.createSession(user.id)
          await setSessionCookie(ctx, { session, user })
          return ctx.json({ memberId: user.id })
        },
      ),
    },
  }) satisfies BetterAuthPlugin
