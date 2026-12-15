import { QueryClient } from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"

import { attachOfflinePersistence } from "./lib/offline-cache.ts"
import { routeTree } from "./routeTree.gen"

export interface RouterContext {
  readonly queryClient: QueryClient
}

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        // Keep hydrated offline queries in memory (30d in ms overflows 32-bit setTimeout).
        gcTime: Infinity,
      },
    },
  })
  attachOfflinePersistence(queryClient)
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    scrollRestoration: true,
  })
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
