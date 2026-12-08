import { Effect, Layer } from "effect"

import { ImportQueue } from "@recipe-dock/domain"

export interface ImportQueueMessage {
  readonly kind: "import"
  readonly importId: string
}

/**
 * Sends Import jobs onto the Worker's Cloudflare Queue binding.
 * When `queue` is undefined (e.g. unit/API test without a queue binding),
 * enqueue is a no-op because tests drive `worker.queue(...)` directly.
 */
export const ImportQueueCF = (queue: Queue | undefined) =>
  Layer.succeed(
    ImportQueue,
    ImportQueue.of({
      enqueue: (importId, delaySeconds) =>
        queue === undefined
          ? Effect.void
          : Effect.promise(() =>
              queue.send(
                { kind: "import", importId } satisfies ImportQueueMessage,
                delaySeconds === undefined ? undefined : { delaySeconds },
              ),
            ).pipe(Effect.asVoid),
    }),
  )
