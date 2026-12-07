import { createFileRoute } from "@tanstack/react-router"

import { ContinueWithGoogle } from "../components/continue-with-google.tsx"

// The landing page. Signed-in Members never see it: the server entry sends
// them straight to My Recipes. The full landing page is a later ticket.
const Landing = () => (
  <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-6 text-center">
    <p className="font-serif text-4xl text-brand-text">recipedock</p>
    <h1 className="font-serif text-3xl">Keep your family's recipes, and cook them tonight.</h1>
    <ContinueWithGoogle />
    <p className="text-sm text-muted-foreground">Free with your Google account</p>
  </main>
)

export const Route = createFileRoute("/")({
  component: Landing,
})
