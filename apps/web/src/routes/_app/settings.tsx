import { Button, buttonVariants } from "@recipe-dock/ui/components/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@recipe-dock/ui/components/field"
import { Trash2Icon } from "@recipe-dock/ui/components/icons"
import { Input } from "@recipe-dock/ui/components/input"
import { NativeSelect, NativeSelectOption } from "@recipe-dock/ui/components/native-select"
import { RadioGroup, RadioGroupItem } from "@recipe-dock/ui/components/radio-group"
import { type ColorSchemeChoice, useColorScheme } from "@recipe-dock/ui/theme"
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import { type FormEvent, useState } from "react"

import { PageTitle } from "../../components/app-shell.tsx"
import { DataExportCard } from "../../components/data-export-card.tsx"
import { SettingsInstallRow } from "../../components/install-prompt.tsx"
import { MemberAvatar } from "../../components/member-avatar.tsx"
import {
  api,
  isRefused,
  meQuery,
  moderationStatusQuery,
  recentlyDeletedQuery,
} from "../../lib/api.ts"
import { countryOptions, isCountryCode } from "../../lib/countries.ts"
import { signOut } from "../../lib/sign-out.ts"

const NAME_RULE = "Use 1 to 40 characters."

const Section = ({
  title,
  children,
}: {
  readonly title: string
  readonly children: React.ReactNode
}) => (
  <section
    aria-labelledby={`settings-${title}`}
    className="flex flex-col gap-4 rounded-2xl border bg-card p-5"
  >
    <h2 id={`settings-${title}`} className="font-serif text-xl">
      {title}
    </h2>
    {children}
  </section>
)

const ProfileForm = () => {
  const { data: me } = useSuspenseQuery(meQuery)
  const queryClient = useQueryClient()
  const [displayName, setDisplayName] = useState(me.displayName)
  const [country, setCountry] = useState(me.country ?? "")
  const [nameError, setNameError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: () =>
      api.members.updateMe({
        payload: {
          displayName,
          country: isCountryCode(country) ? country : null,
        },
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(meQuery.queryKey, updated)
      setDisplayName(updated.displayName)
    },
    onError: (error) => {
      if (isRefused(error)) setNameError(NAME_RULE)
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = displayName.trim()
    if (trimmed.length < 1 || trimmed.length > 40) {
      setNameError(NAME_RULE)
      return
    }
    setNameError(null)
    save.mutate()
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <MemberAvatar member={me} size="lg" />
        <Link
          to="/members/$memberId"
          params={{ memberId: me.id }}
          className="text-sm font-medium text-brand-text underline-offset-4 hover:underline"
        >
          View your profile
        </Link>
      </div>
      <FieldGroup>
        <Field data-invalid={nameError === null ? undefined : true}>
          <FieldLabel htmlFor="display-name">Display name</FieldLabel>
          <Input
            id="display-name"
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.currentTarget.value)
              setNameError(null)
              save.reset()
            }}
            autoComplete="nickname"
            aria-invalid={nameError === null ? undefined : true}
            className="h-10"
          />
          {nameError === null ? (
            <FieldDescription>
              How other members see you. It doesn't have to be unique.
            </FieldDescription>
          ) : (
            <FieldError>{nameError}</FieldError>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="country">Country</FieldLabel>
          <NativeSelect
            id="country"
            value={country}
            onChange={(event) => {
              setCountry(event.currentTarget.value)
              save.reset()
            }}
            className="w-full [&_select]:h-10"
          >
            <NativeSelectOption value="">Not shown</NativeSelectOption>
            {countryOptions.map(({ code, name }) => (
              <NativeSelectOption key={code} value={code}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>
            Optional. Shown next to your name, like "by Aisha · Pakistan".
          </FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" className="h-10 px-5" disabled={save.isPending}>
          Save
        </Button>
        <output className="text-sm text-muted-foreground">{save.isSuccess ? "Saved." : ""}</output>
        {save.isError && !isRefused(save.error) ? (
          <p role="alert" className="text-sm text-destructive">
            We couldn't save that. Please try again.
          </p>
        ) : null}
      </div>
    </form>
  )
}

const themeChoices: ReadonlyArray<{ readonly value: ColorSchemeChoice; readonly label: string }> = [
  { value: "system", label: "Same as device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
]

const ThemeChoice = () => {
  const { choice, setChoice } = useColorScheme()
  return (
    <FieldSet>
      <FieldLegend className="sr-only">Appearance</FieldLegend>
      <RadioGroup
        value={choice}
        onValueChange={(value) => {
          if (value === "system" || value === "light" || value === "dark") setChoice(value)
        }}
        aria-label="Appearance"
      >
        {themeChoices.map(({ value, label }) => (
          <label key={value} className="flex items-center gap-3 py-1">
            <RadioGroupItem value={value} />
            {label}
          </label>
        ))}
      </RadioGroup>
    </FieldSet>
  )
}

const legalLinkClass = "underline underline-offset-4 decoration-line-strong hover:text-foreground"

const Settings = () => {
  const queryClient = useQueryClient()
  const [signingOut, setSigningOut] = useState(false)
  const { data: modStatus } = useQuery(moderationStatusQuery)
  const { data: recentlyDeleted } = useQuery(recentlyDeletedQuery)
  const deletedCount = recentlyDeleted?.recipes.length ?? 0
  return (
    <>
      <PageTitle>Settings</PageTitle>
      <Section title="Profile">
        <ProfileForm />
      </Section>
      <Section title="Appearance">
        <ThemeChoice />
      </Section>
      {modStatus?.isModerator ? (
        <Section title="Moderation">
          <p className="text-sm text-muted-foreground">
            Review reported Public Recipes and Comments.
          </p>
          <div>
            <Link to="/moderation" className={buttonVariants({ variant: "outline", size: "lg" })}>
              Open Moderator queue
            </Link>
          </div>
        </Section>
      ) : null}
      <SettingsInstallRow />
      <Section title="Your data">
        <DataExportCard />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium">Recently deleted</p>
            <p className="text-sm text-muted-foreground">
              Deleted recipes stay recoverable for 30 days before permanent removal.
            </p>
          </div>
          <Link
            to="/recently-deleted"
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <Trash2Icon className="size-4" aria-hidden="true" />
            Recently deleted
            {deletedCount > 0 ? (
              <span className="rounded-full bg-sunken px-1.5 py-0.5 text-xs tabular-nums">
                {deletedCount}
              </span>
            ) : null}
          </Link>
        </div>
      </Section>
      <Section title="About">
        <nav
          aria-label="Legal"
          className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground"
        >
          <a href="/privacy" className={legalLinkClass}>
            Privacy Policy
          </a>
          <a href="/terms" className={legalLinkClass}>
            Terms
          </a>
          <a href="/legal-notice" className={legalLinkClass}>
            Legal notice
          </a>
        </nav>
      </Section>
      <Section title="Account">
        <p className="text-sm text-muted-foreground">
          Signing out ends your session on every device and clears this device.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="lg"
            className="h-10 px-5"
            disabled={signingOut}
            onClick={() => {
              setSigningOut(true)
              void signOut(queryClient).catch(() => setSigningOut(false))
            }}
          >
            Sign out
          </Button>
          <Link
            to="/delete-account"
            className={buttonVariants({ variant: "destructive", size: "lg" })}
          >
            Delete my account
          </Link>
        </div>
      </Section>
    </>
  )
}

export const Route = createFileRoute("/_app/settings")({
  head: () => ({ meta: [{ title: "Settings - Recipe Dock" }] }),
  component: Settings,
})
