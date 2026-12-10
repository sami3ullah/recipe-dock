import { fontPreloads } from "@recipe-dock/ui/fonts"
import { ThemeRoot } from "@recipe-dock/ui/theme"
import { QueryClientProvider } from "@tanstack/react-query"
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router"
import type { ReactNode } from "react"

import type { RouterContext } from "../router.tsx"
import appCss from "../styles/app.css?url"

/**
 * The document. `ThemeRoot` applies the saved light or dark choice to
 * `<html data-color-scheme>` before the first paint, hence
 * `suppressHydrationWarning`.
 */
const RootDocument = ({ children }: { readonly children: ReactNode }) => (
  <html lang="en" data-color-scheme="system" suppressHydrationWarning>
    <head>
      <HeadContent />
    </head>
    <body className="min-h-dvh antialiased">
      <ThemeRoot>{children}</ThemeRoot>
      <Scripts />
    </body>
  </html>
)

const Root = () => {
  const { queryClient } = Route.useRouteContext()
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  )
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content:
          "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
      },
      { name: "color-scheme", content: "light dark" },
      { name: "theme-color", content: "#FBF7F1", media: "(prefers-color-scheme: light)" },
      { name: "theme-color", content: "#17120F", media: "(prefers-color-scheme: dark)" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "Recipe Dock" },
      { title: "Recipe Dock" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "stylesheet", href: appCss },
      ...fontPreloads,
    ],
  }),
  shellComponent: RootDocument,
  component: Root,
})
