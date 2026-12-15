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

/** Settings lives behind the Member's avatar. */
const SettingsLink = ({ withName = false }: { readonly withName?: boolean }) => {
  const { data: me } = useQuery(meQuery)
  if (me === undefined) return null
  return (
    <Link
      to="/settings"
      aria-label="Settings"
      className="flex items-center gap-3 rounded-full p-1 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-[status=active]:bg-muted"
    >
      <MemberAvatar member={me} size="lg" />
      {withName ? (
        <span className="truncate pr-3 text-sm font-medium">{me.displayName}</span>
      ) : null}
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

const WriteRecipeLink = ({ className }: { readonly className?: string }) => {
  const online = useOnline()
  const baseClass = cn(
    buttonVariants({ size: "lg" }),
    "h-11 gap-2 rounded-full px-5 text-base",
    !online && "opacity-50",
    className,
  )
  if (!online) {
    return (
      <button
        type="button"
        aria-disabled="true"
        className={baseClass}
        onClick={() => showToast(OFFLINE_WRITE_MESSAGE)}
      >
        <PenLineIcon className="size-5" />
        Write a recipe
      </button>
    )
  }
  return (
    <Link to="/recipes/new" className={baseClass}>
      <PenLineIcon className="size-5" />
      Write a recipe
    </Link>
  )
}

const ImportButton = ({
  className,
  onClick,
}: {
  readonly className?: string
  readonly onClick: () => void
}) => {
  const online = useOnline()
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      aria-disabled={!online || undefined}
      onClick={() => {
        if (!online) {
          showToast(OFFLINE_WRITE_MESSAGE)
          return
        }
        onClick()
      }}
      className={cn(
        "h-11 gap-2 rounded-full bg-card px-5 text-base",
        !online && "opacity-50",
        className,
      )}
    >
      <UploadIcon className="size-5" aria-hidden="true" />
      Import
    </Button>
  )
}

/**
 * The signed-in frame: a sidebar on desktop (md and up), and on phone a top
 * bar with the avatar, four bottom tabs and a single "+ Add recipe" FAB.
 * Pages render inside `children` and start with their own `<h1>`.
 */
export const AppShell = ({ children }: { readonly children: ReactNode }) => {
  const [importOpen, setImportOpen] = useState(false)
  const pathname = useLocation({ select: (location) => location.pathname })
  const showMobileFab = pathname !== "/import"

  return (
    <NotificationsProvider>
      <div className="min-h-dvh md:grid md:grid-cols-[248px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r bg-card px-4 py-5 md:flex">
          <div className="flex items-center justify-between gap-2">
            <Link to="/recipes" className="px-2 py-1" aria-label="Recipe Dock, My Recipes">
              <Logo />
            </Link>
            <div className="flex items-center gap-1">
              <OfflinePill />
              <NotificationBell />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <WriteRecipeLink />
            <ImportButton onClick={() => setImportOpen(true)} />
          </div>
          <nav aria-label="Main">
            <ul className="flex flex-col gap-1">
              {tabs.map(({ to, label, Icon }) => (
                <li key={to}>
                  <Link
                    to={to}
                    className="flex h-11 items-center gap-3 rounded-xl px-3 font-medium text-muted-foreground hover:bg-muted hover:text-foreground data-[status=active]:bg-blush data-[status=active]:text-brand-text dark:data-[status=active]:bg-accent"
                  >
                    <Icon className="size-5" aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-auto flex flex-col gap-3">
            <Link
              to="/recently-deleted"
              className="flex h-11 items-center gap-3 rounded-xl px-3 font-medium text-muted-foreground hover:bg-muted hover:text-foreground data-[status=active]:bg-blush data-[status=active]:text-brand-text dark:data-[status=active]:bg-accent"
            >
              <Trash2Icon className="size-5" aria-hidden="true" />
              Recently deleted
            </Link>
            <SettingsLink withName />
          </div>
        </aside>

        <div className="flex min-h-dvh flex-col">
          <header className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2 md:hidden">
            <Link to="/recipes" aria-label="Recipe Dock, My Recipes">
              <Logo />
            </Link>
            <div className="flex items-center gap-2">
              <OfflinePill />
              <NotificationBell />
              <SettingsLink />
            </div>
          </header>

          <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-4 pb-44 md:max-w-5xl md:px-10 md:pt-10 md:pb-16">
            {children}
          </main>

          {showMobileFab ? <MobileAddRecipeFab onSelectImport={() => setImportOpen(true)} /> : null}

          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-10 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
          >
            <ul className="flex">
              {tabs.map(({ to, label, Icon }) => (
                <li key={to} className="flex-1">
                  <Link
                    to={to}
                    className="flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground data-[status=active]:font-bold data-[status=active]:text-brand-text"
                  >
                    <Icon className="size-5" aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <ImportChooserSheet open={importOpen} onClose={() => setImportOpen(false)} />
        <UndoToaster />
      </div>
    </NotificationsProvider>
  )
}

/** A page's title row. Every signed-in page starts with one. */
export const PageTitle = ({ children }: { readonly children: ReactNode }) => (
  <h1 className="font-serif text-3xl md:text-4xl">{children}</h1>
)
