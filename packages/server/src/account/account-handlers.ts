import { Effect } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import type {
  DataExportQueue,
  DataExportStore,
  MemberId,
  MemberStore,
  PhotoStore,
} from "@recipe-dock/domain"
import {
  downloadDataExport,
  listDataExports,
  requestDataExport,
  restoreAccount,
} from "@recipe-dock/domain"

import { Api, CurrentMember } from "../api.ts"

type ExportStores = DataExportStore | DataExportQueue | PhotoStore

const exportRunner = Effect.gen(function* () {
  const ports = yield* Effect.context<ExportStores>()
  return <A, E>(use: (member: MemberId) => Effect.Effect<A, E, ExportStores>) =>
    Effect.flatMap(CurrentMember, (member) => Effect.provideContext(use(member), ports))
})

export const DataExportsHandlers = HttpApiBuilder.group(
  Api,
  "dataExports",
  Effect.fn(function* (handlers) {
    const asMember = yield* exportRunner
    return handlers
      .handle("request", () => asMember((member) => requestDataExport(member)))
      .handle("list", () => asMember((member) => listDataExports(member)))
      .handle("download", ({ params }) =>
        asMember((member) => downloadDataExport(member, params.exportId)).pipe(
          Effect.map((file) =>
            HttpServerResponse.fromWeb(
              new Response(file.body, {
                headers: {
                  "content-type": "application/zip",
                  "content-length": String(file.size),
                  "content-disposition": 'attachment; filename="recipe-dock-export.zip"',
                  "cache-control": "private, no-store",
                },
              }),
            ),
          ),
        ),
      )
  }),
)

export const AccountRestoreHandlers = HttpApiBuilder.group(
  Api,
  "accountRestore",
  Effect.fn(function* (handlers) {
    const ports = yield* Effect.context<MemberStore>()
    return handlers.handle("restore", () =>
      Effect.flatMap(CurrentMember, (member) =>
        Effect.provideContext(restoreAccount(member), ports),
      ),
    )
  }),
)
