import { Button, buttonVariants } from "@recipe-dock/ui/components/button"
import {
  BookOpenIcon,
  CompassIcon,
  HeartIcon,
  PenLineIcon,
  Trash2Icon,
  UploadIcon,
  UsersIcon,
  WifiOffIcon,
} from "@recipe-dock/ui/components/icons"
import { Logo } from "@recipe-dock/ui/components/logo"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { Link, useLocation } from "@tanstack/react-router"
import { type ReactNode, useState } from "react"

import { meQuery } from "../lib/api.ts"
import { OFFLINE_WRITE_MESSAGE, useOnline } from "../lib/online.ts"
import { ImportChooserSheet } from "./import-chooser-sheet.tsx"
import { MemberAvatar } from "./member-avatar.tsx"
import { MobileAddRecipeFab } from "./mobile-add-recipe-fab.tsx"
import { NotificationBell, NotificationsProvider } from "./notifications.tsx"
import { showToast, UndoToaster } from "./undo-toast.tsx"

/** The four tabs, in the order the spec gives them. My Recipes is home. */
const tabs = [
  { to: "/recipes", label: "My Recipes", Icon: BookOpenIcon },
  { to: "/favorites", label: "Favorites", Icon: HeartIcon },
  { to: "/groups", label: "Groups", Icon: UsersIcon },
  { to: "/explore", label: "Explore", Icon: CompassIcon },
] as const

const isRecipeDetailPath = (pathname: string) =>
  /^\/recipes\/[^/]+$/.test(pathname) && pathname !== "/recipes/new"

/** Settings lives behind the Member's avatar. */
const SettingsLink = () => {
  const { data: me } = useQuery(meQuery)
  if (me === undefined) return null
  return (
    <Link
      to="/settings"
      aria-label="Settings"
      className="flex items-center rounded-full p-0.5 transition-[transform,background-color] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 data-[status=active]:ring-2 data-[status=active]:ring-primary/50"
    >
      <MemberAvatar member={me} size="lg" />
    </Link>
  )
}

const OfflinePill = () => {
  const online = useOnline()
  if (online) return null
  return (
    <output className="inline-flex items-center gap-1.5 rounded-full border border-border bg-sunken px-2.5 py-1 text-xs font-medium text-muted-foreground">
      <WifiOffIcon className="size-3.5" aria-hidden="true" />
      Offline
    </output>
  )
}

const MastheadWriteLink = () => {
  const online = useOnline()
  const baseClass = cn(
    buttonVariants({ size: "default" }),
    "h-9 gap-1.5 rounded-full px-4 text-sm font-medium",
    !online && "opacity-50",
  )
  if (!online) {
    return (
      <button
        type="button"
        aria-label="Write a recipe"
        aria-disabled="true"
        className={baseClass}
        onClick={() => showToast(OFFLINE_WRITE_MESSAGE)}
      >
        <PenLineIcon className="size-4" aria-hidden="true" />
        Write
      </button>
    )
  }
  return (
    <Link to="/recipes/new" aria-label="Write a recipe" className={baseClass}>
      <PenLineIcon className="size-4" aria-hidden="true" />
      Write
    </Link>
  )
}

const MastheadImportButton = ({ onClick }: { readonly onClick: () => void }) => {
  const online = useOnline()
  return (
    <Button
      type="button"
      variant="outline"
      size="default"
      aria-disabled={!online || undefined}
      onClick={() => {
        if (!online) {
          showToast(OFFLINE_WRITE_MESSAGE)
          return
        }
        onClick()
      }}
      className={cn(
        "h-9 gap-1.5 rounded-full bg-card/85 px-3.5 text-sm font-medium",
        !online && "opacity-50",
      )}
    >
      <UploadIcon className="size-4" aria-hidden="true" />
      Import
    </Button>
  )
}

/**
 * Signed-in editorial shell: sticky frosted top masthead on tablet/desktop
 * (md+) with centered navigation and compact actions; sticky frosted top bar,
 * frosted bottom tab bar, and "+ Add recipe" FAB on phone (< md).
 */
export const AppShell = ({ children }: { readonly children: ReactNode }) => {
  const [importOpen, setImportOpen] = useState(false)
  const pathname = useLocation({ select: (location) => location.pathname })
  const isRecipeDetail = isRecipeDetailPath(pathname)
  const showMobileFab = pathname !== "/import" && !isRecipeDetail

  return (
    <NotificationsProvider>
      <div className="flex min-h-dvh flex-col">
        {/* Desktop & Tablet Editorial Masthead */}
        <header className="sticky top-0 z-30 hidden border-b border-border/80 bg-background/85 backdrop-blur-md md:block">
          <div className="mx-auto flex h-[60px] w-full max-w-6xl items-center justify-between gap-4 px-6 lg:px-10">
            <Link
              to="/recipes"
              aria-label="Recipe Dock, My Recipes"
              className="shrink-0 rounded-md py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Logo />
            </Link>

            <nav aria-label="Main" className="flex h-full items-center">
              <ul className="flex h-full items-center gap-0.5 lg:gap-2">
                {tabs.map(({ to, label }) => (
                  <li key={to} className="h-full">
                    <Link
                      to={to}
                      className="relative flex h-full items-center px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors duration-150 outline-none after:pointer-events-none after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:rounded-full after:bg-primary after:opacity-0 after:transition-opacity after:duration-150 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[status=active]:font-semibold data-[status=active]:text-foreground data-[status=active]:after:opacity-100 lg:px-3"
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="flex shrink-0 items-center gap-2">
              <MastheadImportButton onClick={() => setImportOpen(true)} />
              <MastheadWriteLink />
              <OfflinePill />
              <NotificationBell />
              <SettingsLink />
            </div>
          </div>
        </header>

        {/* Mobile Frosted Top Bar */}
        <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur-md md:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Link to="/recipes" aria-label="Recipe Dock, My Recipes">
              <Logo />
            </Link>
            <div className="flex items-center gap-2">
              <OfflinePill />
              <NotificationBell />
              <SettingsLink />
            </div>
          </div>
        </header>

        <main
          className={cn(
            "mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-4 md:px-6 md:pt-8 md:pb-14 lg:px-10",
            isRecipeDetail ? "pb-28" : "pb-40",
          )}
        >
          {children}
        </main>

        {/* Desktop & Tablet subtle footer keeping Recently deleted reachable */}
        <footer className="hidden border-t border-border/70 md:block">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-4 text-xs text-muted-foreground lg:px-10">
            <span>Recipe Dock</span>
            <Link
              to="/recently-deleted"
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[status=active]:font-medium data-[status=active]:text-brand-text"
            >
              <Trash2Icon className="size-3.5" aria-hidden="true" />
              Recently deleted
            </Link>
          </div>
        </footer>

        {showMobileFab ? <MobileAddRecipeFab onSelectImport={() => setImportOpen(true)} /> : null}

        {!isRecipeDetail ? (
          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-20 border-t border-border/80 bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
          >
            <ul className="flex">
              {tabs.map(({ to, label, Icon }) => (
                <li key={to} className="flex-1">
                  <Link
                    to={to}
                    className="flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground transition-[transform,color] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 data-[status=active]:font-bold data-[status=active]:text-brand-text"
                  >
                    <Icon className="size-5" aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <ImportChooserSheet open={importOpen} onClose={() => setImportOpen(false)} />
        <UndoToaster />
      </div>
    </NotificationsProvider>
  )
}

/** A page's title row. Every signed-in page starts with one. */
export const PageTitle = ({
  children,
  className,
}: {
  readonly children: ReactNode
  readonly className?: string
}) => (
  <h1 className={cn("font-serif text-3xl tracking-tight md:text-4xl", className)}>{children}</h1>
)
