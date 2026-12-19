import { Button, buttonVariants } from "@recipe-dock/ui/components/button"
import { EllipsisIcon, EyeOffIcon, LockIcon, Trash2Icon } from "@recipe-dock/ui/components/icons"
import { Popover, PopoverContent, PopoverTrigger } from "@recipe-dock/ui/components/popover"
import { Sheet, SheetContent, SheetTitle } from "@recipe-dock/ui/components/sheet"
import { cn } from "@recipe-dock/ui/lib/utils"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { type ComponentType, type ReactNode, useState } from "react"

import { api, failureOf, type Recipe } from "../lib/api.ts"
import { forgetOfflineRecipe } from "../lib/offline-cache.ts"
import { OFFLINE_WRITE_MESSAGE, useOnline } from "../lib/online.ts"
import { queryKeys } from "../lib/query-keys.ts"
import { useDesktop } from "../lib/use-desktop.ts"
import { ConfirmSheet } from "./confirm-sheet.tsx"
import { showToast, showUndoToast } from "./undo-toast.tsx"

/** What the menu needs to know about the Recipe it acts on. */
export type MenuRecipe = Pick<Recipe, "id" | "version" | "title" | "state" | "visibility">

const statusText = ({ state, visibility }: MenuRecipe) =>
  state === "draft"
    ? "Draft"
    : visibility === "public"
      ? "Published · Public"
      : visibility === "group"
        ? "Published · Groups"
        : "Published · Private"

const titleOf = ({ title }: MenuRecipe) => (title.trim() === "" ? "Untitled recipe" : title)

const MenuRow = ({
  Icon,
  danger = false,
  onClick,
  children,
}: {
  readonly Icon: ComponentType<{ readonly className?: string }>
  readonly danger?: boolean
  readonly onClick: () => void
  readonly children: ReactNode
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "flex h-12 w-full items-center gap-3 rounded-xl px-2 text-left text-base font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
      danger && "text-destructive",
    )}
  >
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 items-center justify-center rounded-full bg-muted",
        danger && "bg-destructive/10",
      )}
    >
      <Icon className="size-4" />
    </span>
    {children}
  </button>
)

/**
 * The Recipe's "⋯" menu, for its owner: Unpublish and Delete. A sheet on
 * phone, a popover on desktop, headed by the Recipe's name and status.
 *
 * Unpublish asks first and suggests "Make it Private instead". Delete asks
 * first only for a Published Recipe; both deletes go to My Recipes with an
 * Undo toast. `onChange` hears about a Recipe that changed but stays open
 * (unpublished, or made Private), so an editor can carry on from its new
 * version.
 */
export const RecipeMenu = ({
  recipe,
  onChange,
  className,
}: {
  readonly recipe: MenuRecipe
  readonly onChange?: (recipe: Recipe) => void
  readonly className?: string
}) => {
  const desktop = useDesktop()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const online = useOnline()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState<"unpublish" | "delete" | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.recipes.all })
    await queryClient.invalidateQueries({ queryKey: queryKeys.groups.all })
  }

  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      await action()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const changed = async (next: Recipe) => {
    setConfirm(null)
    await refresh()
    onChange?.(next)
  }

  const unpublish = () =>
    run(async () => changed(await api.recipes.unpublish({ params: { recipeId: recipe.id } })))

  const makePrivate = () =>
    run(async () => {
      try {
        await changed(
          await api.recipes.publish({
            params: { recipeId: recipe.id },
            payload: { baseVersion: recipe.version, visibility: "private" },
          }),
        )
      } catch (error) {
        // Changed on another device meanwhile: show the latest and let the owner choose again.
        if (failureOf<"recipes", "publish", "StaleRecipe">(error, "StaleRecipe") !== undefined) {
          await refresh()
        }
        throw error
      }
    })

  const remove = () =>
    run(async () => {
      await api.recipes.delete({ params: { recipeId: recipe.id } })
      setConfirm(null)
      forgetOfflineRecipe(queryClient, recipe.id)
      void refresh()
      void navigate({ to: "/recipes" })
      showUndoToast("Recipe deleted", () => {
        void api.recipes.restore({ params: { recipeId: recipe.id } }).then(refresh)
      })
    })

  const choose = (action: "unpublish" | "delete") => {
    setOpen(false)
    if (!online) {
      showToast(OFFLINE_WRITE_MESSAGE)
      return
    }
    setFailed(false)
    // A Draft has nobody to warn: it goes at once, with Undo.
    if (action === "delete" && recipe.state === "draft") void remove()
    else setConfirm(action)
  }

  const header = (
    <div className="flex flex-col gap-0.5 px-2 pb-2">
      <p className="truncate font-serif text-xl">{titleOf(recipe)}</p>
      <p className="text-sm text-muted-foreground">{statusText(recipe)}</p>
    </div>
  )
  const rows = (
    <div className="flex flex-col">
      {recipe.state === "published" ? (
        <MenuRow Icon={EyeOffIcon} onClick={() => choose("unpublish")}>
          Unpublish
        </MenuRow>
      ) : null}
      <MenuRow Icon={Trash2Icon} danger onClick={() => choose("delete")}>
        Delete
      </MenuRow>
    </div>
  )
  const triggerClass = cn(
    buttonVariants({ variant: "ghost", size: "icon-lg" }),
    "rounded-full",
    className,
  )

  return (
    <>
      {desktop ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger aria-label="Recipe menu" className={triggerClass}>
            <EllipsisIcon className="size-5" />
          </PopoverTrigger>
          <PopoverContent
            align="end"
            aria-label="Recipe menu"
            className="w-72 rounded-2xl border p-2 shadow-xl"
          >
            {header}
            {rows}
          </PopoverContent>
        </Popover>
      ) : (
        <>
          <button
            type="button"
            aria-label="Recipe menu"
            className={triggerClass}
            onClick={() => setOpen(true)}
          >
            <EllipsisIcon className="size-5" />
          </button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetContent
              side="bottom"
              showCloseButton={false}
              aria-label="Recipe menu"
              className="mx-auto max-w-xl rounded-t-3xl p-3 pb-[max(env(safe-area-inset-bottom),1rem)]"
            >
              <SheetTitle className="sr-only">Recipe menu</SheetTitle>
              {header}
              {rows}
            </SheetContent>
          </Sheet>
        </>
      )}

      <ConfirmSheet
        open={confirm === "unpublish"}
        title="Unpublish this recipe?"
        action="Unpublish"
        busy={busy}
        failed={failed}
        onConfirm={() => void unpublish()}
        onClose={() => setConfirm(null)}
        extra={
          recipe.visibility === "private" ? null : (
            <div className="flex flex-col gap-2 rounded-2xl bg-sunken p-4">
              <p>Just want to hide it?</p>
              <Button
                type="button"
                variant="outline"
                className="h-11 gap-2 self-start rounded-full px-4"
                onClick={() => void makePrivate()}
              >
                <LockIcon className="size-4" />
                Make it Private instead
              </Button>
            </div>
          )
        }
      >
        <p>
          Hidden from everyone. It goes back to your Drafts, and its Likes, Comments and Favorites
          come back when you publish it again.
        </p>
      </ConfirmSheet>

      <ConfirmSheet
        open={confirm === "delete"}
        title="Delete this recipe?"
        action="Delete"
        danger
        busy={busy}
        failed={failed}
        onConfirm={() => void remove()}
        onClose={() => setConfirm(null)}
      >
        <p>{titleOf(recipe)} disappears for everyone, with its Likes, Comments and Favorites.</p>
        <p>Recoverable for 30 days from Recently deleted.</p>
      </ConfirmSheet>
    </>
  )
}
