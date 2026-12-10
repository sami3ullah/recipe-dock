import { Effect } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import type { DataExportQueue, DataExportStore, MemberStore, PhotoStore } from "@recipe-dock/domain"
import {
  downloadDataExport,
  listDataExports,
  requestDataExport,
  restoreAccount,
} from "@recipe-dock/domain"

import { Api } from "../api.ts"
import { makeMemberRunner } from "../member-runner.ts"

type ExportStores = DataExportStore | DataExportQueue | PhotoStore

const exportRunner = makeMemberRunner<ExportStores>()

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
    const asMember = yield* makeMemberRunner<MemberStore>()
    return handlers.handle("restore", () => asMember((member) => restoreAccount(member)))
  }),
)
