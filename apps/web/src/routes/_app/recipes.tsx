import { Avatar, AvatarFallback, AvatarImage } from "@recipe-dock/ui/components/avatar"
import { Button } from "@recipe-dock/ui/components/button"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"

import { api, meQuery } from "../../lib/api.ts"

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")

const MyRecipes = () => {
  const { data: me } = useQuery(meQuery)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const signOut = async () => {
    await api.auth.signOut()
    queryClient.clear()
    await navigate({ to: "/" })
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4">
      <header className="flex items-center justify-between py-4">
        <nav aria-label="Main">
          <span className="font-serif text-2xl text-brand-text">recipedock</span>
        </nav>
        {me === undefined ? null : (
          <div className="flex items-center gap-3">
            <Avatar>
              {me.avatarUrl === null ? null : <AvatarImage src={me.avatarUrl} alt="" />}
              <AvatarFallback>{initials(me.displayName)}</AvatarFallback>
            </Avatar>
            <span className="text-sm">{me.displayName}</span>
            <Button variant="ghost" onClick={signOut}>
              Sign out
            </Button>
          </div>
        )}
      </header>
      <main className="flex flex-1 flex-col gap-4 py-6">
        <h1 className="font-serif text-3xl">My Recipes</h1>
        <p className="text-muted-foreground">
          No recipes yet. Your recipes will live here once you write or import one.
        </p>
      </main>
    </div>
  )
}

export const Route = createFileRoute("/_app/recipes")({
  head: () => ({ meta: [{ title: "My Recipes - Recipe Dock" }] }),
  component: MyRecipes,
})
