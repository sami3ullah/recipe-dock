import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"

/**
 * An author's name that opens their Member Profile. Use it wherever a
 * Member's name appears: Recipes, Comments, Group member lists.
 */
export const MemberLink = ({
  memberId,
  children,
}: {
  readonly memberId: string
  readonly children: ReactNode
}) => (
  <Link
    to="/members/$memberId"
    params={{ memberId }}
    className="font-medium underline-offset-4 hover:underline"
  >
    {children}
  </Link>
)
