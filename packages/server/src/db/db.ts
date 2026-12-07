import * as D1Client from "@effect/sql-d1/D1Client"
import * as EffectD1 from "drizzle-orm/effect-d1"
import type { Effect } from "effect"
import { Context, Layer } from "effect"

import { relations } from "./schema.ts"

const makeDb = EffectD1.makeWithDefaults({ relations })

/** Drizzle on D1, where every query is an Effect. No `db.transaction()` on D1: use `db.$client.batch`. */
export class Db extends Context.Service<Db, Effect.Success<typeof makeDb>>()("recipe-dock/Db") {}

export const DbLive = (d1: D1Database) =>
  Layer.effect(Db, makeDb).pipe(Layer.provide(D1Client.layer({ db: d1 })), Layer.orDie)
