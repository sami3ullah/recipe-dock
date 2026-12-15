import { Avatar, AvatarFallback, AvatarImage } from "@recipe-dock/ui/components/avatar"

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" })

/** Up to two initials, e.g. "Aisha Khan" gives "AK". Whole characters, emoji included. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(
      (part) =>
        graphemes.segment(part)[Symbol.iterator]().next().value?.segment.toUpperCase() ?? "",
    )
    .join("")

/** A Member's Google photo, or their initials when there is none. */
export const MemberAvatar = ({
  member,
  size = "default",
  className,
}: {
  readonly member: { readonly displayName: string; readonly avatarUrl: string | null }
  readonly size?: "default" | "sm" | "lg"
  readonly className?: string
}) => (
  <Avatar size={size} {...(className === undefined ? {} : { className })}>
    {member.avatarUrl === null ? null : (
      <AvatarImage src={member.avatarUrl} alt="" referrerPolicy="no-referrer" />
    )}
    <AvatarFallback>{initials(member.displayName)}</AvatarFallback>
  </Avatar>
)
