import { GoogleButton } from "@recipe-dock/ui/components/google-button"

import { api } from "../lib/api.ts"

/** The only way in. No fine print under it, on any sign-in surface. */
export const ContinueWithGoogle = ({
  returnTo = "/recipes",
  className,
}: {
  readonly returnTo?: string
  readonly className?: string
}) => (
  <GoogleButton
    {...(className === undefined ? {} : { className })}
    onClick={() => api.auth.signInWithGoogle(returnTo)}
  />
)
