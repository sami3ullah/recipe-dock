import { eq } from "drizzle-orm"
import { Effect, Layer } from "effect"

import { MemberNotFound, MemberProfile, MemberStore } from "@recipe-dock/domain"

import { Db } from "../db/db.ts"
import { user } from "../db/schema.ts"

export const MemberStoreD1 = Layer.effect(
  MemberStore,
  Effect.gen(function* () {
    const db = yield* Db
    return MemberStore.of({
      profile: (id) =>
        db
          .select({ name: user.name, image: user.image })
          .from(user)
          .where(eq(user.id, id))
          .pipe(
            Effect.orDie,
            Effect.flatMap(([row]) =>
              row === undefined
                ? Effect.fail(new MemberNotFound({ id }))
                : Effect.succeed(
                    new MemberProfile({ id, displayName: row.name, avatarUrl: row.image }),
                  ),
            ),
          ),
    })
  }),
)
