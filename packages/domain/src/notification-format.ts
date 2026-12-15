/**
 * Pure, framework-free Notification formatting and badge helpers. Kept free
 * of Effect so the browser can import this module directly.
 */

export const notificationKinds = [
  "comment_reply",
  "recipe_comment",
  "recipe_liked",
  "group_added",
  "group_removed",
  "group_deleted",
  "group_joined",
  "group_admin",
  "group_recipe_removed",
  "report_dismissed",
  "report_actioned",
  "recipe_hidden",
  "recipe_restored",
  "comment_hidden",
  "comment_restored",
  "import_done",
  "data_export_ready",
] as const

export type NotificationKind = (typeof notificationKinds)[number]

export interface FormattableNotification {
  readonly kind: NotificationKind
  readonly leadActor: { readonly displayName: string } | null
  readonly actorCount: number
  readonly targetTitle: string | null
  readonly groupName: string | null
}

/** Bell badge text: hidden at 0, exact 1-9, capped at "9+". */
export const unreadBadgeLabel = (count: number): string | null => {
  if (count <= 0) return null
  return count > 9 ? "9+" : String(count)
}

/** Human-readable copy for one Notification, used in both the bell list and toasts. */
export const formatNotification = (notification: FormattableNotification): string => {
  const actor = notification.leadActor?.displayName ?? "Someone"
  const title = notification.targetTitle ?? "your recipe"
  const group = notification.groupName ?? notification.targetTitle ?? "a group"

  switch (notification.kind) {
    case "recipe_liked": {
      const others = notification.actorCount - 1
      if (others <= 0) return `${actor} liked ${title}`
      return `${actor} and ${others} ${others === 1 ? "other" : "others"} liked ${title}`
    }
    case "recipe_comment":
      return `${actor} commented on ${title}`
    case "comment_reply":
      return `${actor} replied to your comment on ${title}`
    case "group_added":
      return `${actor} added you to ${group}`
    case "group_removed":
      return `You were removed from ${group}`
    case "group_deleted":
      return `${group} was deleted`
    case "group_joined":
      return `${actor} joined ${group}`
    case "group_admin":
      return `You are now Group Admin of ${group}`
    case "group_recipe_removed":
      return `${title} was removed from ${group}`
    case "report_dismissed":
      return "Your report was reviewed and no action was taken"
    case "report_actioned":
      return "Your report was reviewed and the content was hidden"
    case "recipe_hidden":
      return `${title} was hidden by a Moderator`
    case "recipe_restored":
      return `${title} was restored by a Moderator`
    case "comment_hidden":
      return `Your comment on ${title} was hidden by a Moderator`
    case "comment_restored":
      return `Your comment on ${title} was restored by a Moderator`
    case "import_done":
      if (
        notification.targetTitle !== null &&
        /^Found \d+ recipes$/i.test(notification.targetTitle)
      ) {
        return `${notification.targetTitle} — ready to check`
      }
      return notification.targetTitle !== null && notification.targetTitle.trim() !== ""
        ? `Your imported recipe "${notification.targetTitle}" is ready to check`
        : "Your imported recipe is ready to check"
    case "data_export_ready":
      return "Your data export is ready to download (expires in 7 days)"
    default:
      return `${actor} updated ${title}`
  }
}
