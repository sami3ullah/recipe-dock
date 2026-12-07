import { Button } from "@recipe-dock/ui/components/button"

import { api } from "../lib/api.ts"

export const ContinueWithGoogle = ({ returnTo = "/recipes" }: { readonly returnTo?: string }) => (
  <Button
    size="lg"
    className="h-12 px-6 text-base"
    onClick={() => api.auth.signInWithGoogle(returnTo)}
  >
    Continue with Google
  </Button>
)
