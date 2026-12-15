import { formatNotification, unreadBadgeLabel } from "@recipe-dock/domain/notification-format"
import { Button } from "@recipe-dock/ui/components/button"
import { BellIcon } from "@recipe-dock/ui/components/icons"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@recipe-dock/ui/components/sheet"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate, useRouterState } from "@tanstack/react-router"
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"

import {
  api,
  type NotificationItem,
  type NotificationPage,
  notificationsQuery,
} from "../lib/api.ts"
import { MemberAvatar } from "./member-avatar.tsx"

/** Check about once a minute while visible; paused in the background. */
const POLL_INTERVAL_MS = 60_000
/** How long a Notification toast stays visible. */
const TOAST_DURATION_MS = 5000
/** Horizontal swipe distance (px) that dismisses a toast while leaving it unread. */
const SWIPE_DISMISS_PX = 50

interface NotificationContextValue {
  readonly notifications: ReadonlyArray<NotificationItem>
  readonly unreadCount: number
  readonly panelOpen: boolean
  readonly openPanel: () => void
  readonly closePanel: () => void
  readonly toastItems: ReadonlyArray<NotificationItem>
  readonly dismissToast: () => void
  readonly openNotification: (item: NotificationItem, markSingleRead: boolean) => void
}

const NotificationContext = createContext<NotificationContextValue | null>(null)

const useNotifications = () => {
  const ctx = useContext(NotificationContext)
  if (ctx === null) throw new Error("NotificationBell must be used inside NotificationsProvider")
  return ctx
}

/** Editor and Cook Mode stay quiet: never show Notification toasts there. */
const isQuietRoute = (pathname: string) =>
  pathname === "/recipes/new" || pathname.endsWith("/edit") || pathname.endsWith("/cook")

const relativeTime = (timestamp: number) => {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSec < 60) return "Just now"
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays < 30) return `${diffDays}d ago`
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

export const NotificationsProvider = ({ children }: { readonly children: ReactNode }) => {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })

  const [panelOpen, setPanelOpen] = useState(false)
  const [toastItems, setToastItems] = useState<ReadonlyArray<NotificationItem>>([])

  const seenRef = useRef<Map<string, number>>(new Map())
  const initializedRef = useRef(false)
  const lastPathnameRef = useRef(pathname)
  const panelOpenRef = useRef(panelOpen)
  useEffect(() => {
    panelOpenRef.current = panelOpen
  }, [panelOpen])

  const { data, refetch } = useQuery({
    ...notificationsQuery,
    refetchInterval: POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  })

  // Check on return from background tab.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refetch()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => document.removeEventListener("visibilitychange", onVisibility)
  }, [refetch])

  // Check on tab switch (route change inside the app).
  useEffect(() => {
    if (lastPathnameRef.current === pathname) return
    lastPathnameRef.current = pathname
    void refetch()
  }, [pathname, refetch])

  // Detect Notifications arriving while the app is open.
  useEffect(() => {
    if (data === undefined) return
    if (!initializedRef.current) {
      for (const item of data.notifications) seenRef.current.set(item.id, item.bumpedAt)
      initializedRef.current = true
      return
    }

    const newlyArrived: Array<NotificationItem> = []
    for (const item of data.notifications) {
      const prevBumped = seenRef.current.get(item.id)
      if (!item.read && (prevBumped === undefined || item.bumpedAt > prevBumped)) {
        newlyArrived.push(item)
      }
      seenRef.current.set(item.id, item.bumpedAt)
    }

    if (newlyArrived.length > 0 && !panelOpenRef.current && !isQuietRoute(pathname)) {
      setToastItems((prev) => {
        const byId = new Map<string, NotificationItem>()
        for (const item of [...newlyArrived, ...prev]) {
          if (!byId.has(item.id)) byId.set(item.id, item)
        }
        return [...byId.values()]
      })
    }
  }, [data, pathname])

  // Auto-dismiss the toast after ~5 s.
  useEffect(() => {
    const timer =
      toastItems.length === 0 ? undefined : setTimeout(() => setToastItems([]), TOAST_DURATION_MS)
    return () => clearTimeout(timer)
  }, [toastItems])

  const markAllRead = useCallback(() => {
    queryClient.setQueryData<NotificationPage>(notificationsQuery.queryKey, (prev) =>
      prev === undefined
        ? prev
        : {
            ...prev,
            unreadCount: 0,
            notifications: prev.notifications.map((item) => ({ ...item, read: true })),
          },
    )
    void api.notifications
      .markAllRead()
      .then(() => queryClient.invalidateQueries({ queryKey: notificationsQuery.queryKey }))
  }, [queryClient])

  const openPanel = useCallback(() => {
    setPanelOpen(true)
    setToastItems([])
    markAllRead()
  }, [markAllRead])

  const closePanel = useCallback(() => setPanelOpen(false), [])

  const dismissToast = useCallback(() => setToastItems([]), [])

  const openNotification = useCallback(
    (item: NotificationItem, markSingleRead: boolean) => {
      setPanelOpen(false)
      setToastItems([])

      if (markSingleRead && !item.read) {
        queryClient.setQueryData<NotificationPage>(notificationsQuery.queryKey, (prev) =>
          prev === undefined
            ? prev
            : {
                ...prev,
                unreadCount: Math.max(0, prev.unreadCount - 1),
                notifications: prev.notifications.map((n) =>
                  n.id === item.id ? { ...n, read: true } : n,
                ),
              },
        )
        void api.notifications
          .markRead({ params: { notificationId: item.id } })
          .then(() => queryClient.invalidateQueries({ queryKey: notificationsQuery.queryKey }))
      }

      if (item.kind === "data_export_ready") {
        if (item.exportId !== null && item.exportId !== undefined) {
          window.location.assign(
            `/api/me/data-exports/${encodeURIComponent(item.exportId)}/download`,
          )
        } else {
          void navigate({ to: "/settings" })
        }
        return
      }
      if (item.kind === "import_done") {
        if (item.recipeId !== null) {
          void navigate({
            to: "/recipes/$recipeId/edit",
            params: { recipeId: item.recipeId },
            search: { screen: "review" },
          })
        } else {
          void navigate({ to: "/recipes" })
        }
        return
      }
      if (
        (item.kind === "recipe_comment" ||
          item.kind === "comment_reply" ||
          item.kind === "comment_hidden" ||
          item.kind === "comment_restored") &&
        item.recipeId !== null
      ) {
        void navigate({
          to: "/recipes/$recipeId",
          params: { recipeId: item.recipeId },
          ...(item.commentId === null ? {} : { hash: `comment-${item.commentId}` }),
        })
        return
      }
      if (
        (item.kind === "recipe_liked" ||
          item.kind === "group_recipe_removed" ||
          item.kind === "recipe_hidden" ||
          item.kind === "recipe_restored") &&
        item.recipeId !== null
      ) {
        void navigate({ to: "/recipes/$recipeId", params: { recipeId: item.recipeId } })
        return
      }
      if (item.kind === "report_dismissed" || item.kind === "report_actioned") {
        return
      }
      if (
        (item.kind === "group_added" ||
          item.kind === "group_joined" ||
          item.kind === "group_admin") &&
        item.groupId !== null
      ) {
        void navigate({ to: "/groups/$groupId", params: { groupId: item.groupId } })
        return
      }
      void navigate({ to: "/groups" })
    },
    [navigate, queryClient],
  )

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications: data?.notifications ?? [],
      unreadCount: data?.unreadCount ?? 0,
      panelOpen,
      openPanel,
      closePanel,
      toastItems,
      dismissToast,
      openNotification,
    }),
    [data, panelOpen, openPanel, closePanel, toastItems, dismissToast, openNotification],
  )

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <NotificationSheet />
      <NotificationToaster />
    </NotificationContext.Provider>
  )
}

/** Bell button with unread count capped at "9+". Tapping opens the list and marks all as read. */
export const NotificationBell = () => {
  const { unreadCount, openPanel } = useNotifications()
  const badge = unreadBadgeLabel(unreadCount)

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={openPanel}
      aria-label={unreadCount > 0 ? `Notifications (${badge} unread)` : "Notifications"}
      className="relative size-10 rounded-full"
    >
      <BellIcon className="size-5" aria-hidden="true" />
      {badge === null ? null : (
        <span
          data-testid="notification-badge"
          className="absolute top-1 right-1 flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] leading-4 font-semibold text-primary-foreground"
        >
          {badge}
        </span>
      )}
    </Button>
  )
}

const NotificationSheet = () => {
  const { notifications, panelOpen, closePanel, openNotification } = useNotifications()

  return (
    <Sheet open={panelOpen} onOpenChange={(open) => (open ? undefined : closePanel())}>
      <SheetContent side="right" className="flex w-full max-w-md flex-col gap-0 p-0">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="font-serif text-2xl">Notifications</SheetTitle>
          <SheetDescription className="sr-only">
            Recent activity on your recipes and groups
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {notifications.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">
              No notifications yet.
            </p>
          ) : (
            <ul className="divide-y">
              {notifications.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openNotification(item, false)}
                    className="flex w-full items-start gap-3 px-5 py-3.5 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  >
                    {item.leadActor === null ? (
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                        <BellIcon className="size-4" aria-hidden="true" />
                      </div>
                    ) : (
                      <MemberAvatar member={item.leadActor} size="default" />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm leading-snug text-foreground">
                        {formatNotification(item)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {relativeTime(item.bumpedAt)}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

/**
 * Gentle toast for Notifications arriving while the app is open: ~5 s,
 * combined when several arrive, tap opens and marks read, swipe leaves unread.
 */
const NotificationToaster = () => {
  const { toastItems, dismissToast, openNotification, openPanel } = useNotifications()
  const [dragX, setDragX] = useState(0)
  const startXRef = useRef<number | null>(null)
  const swipedRef = useRef(false)

  if (toastItems.length === 0) return null

  const first = toastItems[0]
  if (first === undefined) return null

  const message =
    toastItems.length === 1
      ? formatNotification(first)
      : `${formatNotification(first)} and ${toastItems.length - 1} more`

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    startXRef.current = event.clientX
    swipedRef.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (startXRef.current === null) return
    const dx = event.clientX - startXRef.current
    setDragX(dx)
    if (Math.abs(dx) >= SWIPE_DISMISS_PX) swipedRef.current = true
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (startXRef.current === null) return
    const dx = event.clientX - startXRef.current
    startXRef.current = null
    setDragX(0)
    if (Math.abs(dx) >= SWIPE_DISMISS_PX) {
      dismissToast()
    }
  }

  const onClick = () => {
    if (swipedRef.current) {
      swipedRef.current = false
      return
    }
    if (toastItems.length === 1) {
      openNotification(first, true)
    } else {
      openPanel()
    }
  }

  return (
    <output
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),0.75rem)] z-50 flex justify-center px-4 md:top-6"
    >
      <button
        type="button"
        data-testid="notification-toast"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          startXRef.current = null
          setDragX(0)
        }}
        onClick={onClick}
        style={dragX === 0 ? undefined : { transform: `translateX(${dragX}px)` }}
        className="pointer-events-auto flex max-w-md touch-pan-y items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-left text-sm text-foreground shadow-lg transition-opacity hover:bg-muted"
      >
        <BellIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="line-clamp-2">{message}</span>
      </button>
    </output>
  )
}
