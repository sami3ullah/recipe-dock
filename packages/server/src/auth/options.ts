import type { BetterAuthOptions } from "better-auth"

export interface AuthConfig {
  readonly googleClientId: string
  readonly googleClientSecret: string
  readonly secret: string
  readonly allowedHosts: ReadonlyArray<string>
  readonly plugins?: BetterAuthOptions["plugins"]
}

/**
 * Better Auth with Google only. Pure options so the CLI schema generator and
 * the Worker build exactly the same configuration.
 *
 * - A Member is identified by Google `sub` (Better Auth's `account.accountId`).
 * - Sessions live in D1 and are read on every request: no cookie cache.
 */
export const authOptions = (c: AuthConfig) =>
  ({
    basePath: "/api/auth",
    // The protocol follows the request URL ("auto").
    baseURL: { allowedHosts: [...c.allowedHosts] },
    secret: c.secret,
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: c.googleClientId,
        clientSecret: c.googleClientSecret,
        prompt: "select_account",
        // `name` and `image` follow Google on every sign-in. A Member's own
        // display name (a later ticket) is stored separately so Google never
        // overwrites it.
        overrideUserInfoOnSignIn: true,
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    account: {
      accountLinking: { enabled: false },
      encryptOAuthTokens: true,
    },
    advanced: {
      database: { joins: true },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    disabledPaths: ["/update-user", "/delete-user", "/change-email", "/link-social"],
    telemetry: { enabled: false },
    plugins: c.plugins ?? [],
  }) satisfies BetterAuthOptions
