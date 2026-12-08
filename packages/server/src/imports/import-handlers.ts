import { Effect } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"

import type {
  ImportQueue,
  ImportStore,
  MemberId,
  PhotoStore,
  RecipeStore,
} from "@recipe-dock/domain"
import {
  cancelImport,
  confirmOriginalPhoto,
  createImport,
  deleteOriginal,
  dismissImport,
  getImport,
  importAgain,
  myImports,
  originalPhotoFile,
  requestOriginalPhotoUpload,
  retryImport,
  typeItMyself,
  viewOriginal,
} from "@recipe-dock/domain"

import { Api, CurrentMember } from "../api.ts"

type Stores = ImportStore | ImportQueue | PhotoStore | RecipeStore

const memberRunner = Effect.gen(function* () {
  const ports = yield* Effect.context<Stores>()
  return <A, E>(use: (member: MemberId) => Effect.Effect<A, E, Stores>) =>
    Effect.flatMap(CurrentMember, (member) => Effect.provideContext(use(member), ports))
})

export const ImportsHandlers = HttpApiBuilder.group(
  Api,
  "imports",
  Effect.fn(function* (handlers) {
    const asMember = yield* memberRunner
    return handlers
      .handle("requestOriginalPhotoUpload", ({ payload }) =>
        asMember((member) => requestOriginalPhotoUpload(member, payload)),
      )
      .handle("confirmOriginalPhoto", ({ params }) =>
        asMember((member) => confirmOriginalPhoto(member, params.photoId)),
      )
      .handle("create", ({ payload }) => asMember((member) => createImport(member, payload)))
      .handle("list", () => asMember((member) => myImports(member)))
      .handle("get", ({ params }) => asMember((member) => getImport(member, params.importId)))
      .handle("cancel", ({ params }) => asMember((member) => cancelImport(member, params.importId)))
      .handle("retry", ({ params }) => asMember((member) => retryImport(member, params.importId)))
      .handle("dismiss", ({ params }) =>
        asMember((member) => dismissImport(member, params.importId)),
      )
      .handle("typeItMyself", ({ params }) =>
        asMember((member) => typeItMyself(member, params.importId)),
      )
      .handle("getOriginal", ({ params }) =>
        asMember((member) => viewOriginal(member, params.originalId)),
      )
      .handle("originalPhoto", ({ params }) =>
        asMember((member) => originalPhotoFile(member, params.originalId, params.photoId)).pipe(
          Effect.map((file) =>
            HttpServerResponse.fromWeb(
              new Response(file.body, {
                headers: {
                  "content-type": file.contentType,
                  "content-length": String(file.size),
                  "cache-control": "private, max-age=31536000, immutable",
                },
              }),
            ),
          ),
        ),
      )
      .handle("deleteOriginal", ({ params }) =>
        asMember((member) => deleteOriginal(member, params.originalId)),
      )
      .handle("importAgain", ({ params }) =>
        asMember((member) => importAgain(member, params.originalId)),
      )
  }),
)
