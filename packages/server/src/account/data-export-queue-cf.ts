import { Effect, Layer } from "effect"

import { DataExportQueue } from "@recipe-dock/domain"

export interface DataExportQueueMessage {
  readonly kind: "export"
  readonly exportId: string
}

/**
 * Sends Data Export jobs onto the Worker's Cloudflare Queue binding
 * (shared with Import jobs, dispatched by `kind`).
 */
export const DataExportQueueCF = (queue: Queue | undefined) =>
  Layer.succeed(
    DataExportQueue,
    DataExportQueue.of({
      enqueue: (exportId) =>
        queue === undefined
          ? Effect.void
          : Effect.promise(() =>
              queue.send({ kind: "export", exportId } satisfies DataExportQueueMessage),
            ).pipe(Effect.asVoid),
    }),
  )
