import { Button } from "@recipe-dock/ui/components/button"

export type TutorialStep = 1 | 2 | 3

/**
 * First-time hands-on Cook Mode tutorial:
 * 1) Tap lower 60% for next Step
 * 2) Tap upper 40% to go back
 * 3) Basket spotlight ("Ingredients live here")
 * Skippable at any point.
 */
export const CookTutorial = ({
  step,
  onTryNext,
  onTryBack,
  onFinish,
  onSkip,
}: {
  readonly step: TutorialStep
  readonly onTryNext: () => void
  readonly onTryBack: () => void
  readonly onFinish: () => void
  readonly onSkip: () => void
}) => {
  if (step === 3) {
    return (
      <dialog
        open
        aria-label="Cook Mode tutorial"
        data-nozone
        className="fixed inset-0 z-40 m-0 flex h-full max-h-none w-full max-w-none flex-col items-end border-0 bg-black/70 px-4 pt-16 text-inherit"
      >
        <div className="w-full max-w-xs rounded-2xl border bg-card p-5 text-card-foreground shadow-xl">
          <p className="text-xs font-semibold tracking-wide text-primary uppercase">3 of 3</p>
          <h2 className="mt-1 font-serif text-2xl">Ingredients live here</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            The number shows how many this Step needs. Tap the basket to see them and tick them off.
          </p>
          <div className="mt-4 flex items-center justify-between gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onSkip}>
              Skip
            </Button>
            <Button type="button" size="sm" onClick={onFinish}>
              Let&apos;s cook
            </Button>
          </div>
        </div>
      </dialog>
    )
  }

  const isForward = step === 1
  return (
    <dialog
      open
      aria-label="Cook Mode tutorial"
      data-nozone
      className="fixed inset-x-0 top-14 bottom-0 z-40 m-0 flex h-[calc(100dvh-3.5rem)] max-h-none w-full max-w-none flex-col border-0 bg-transparent p-0 text-inherit"
    >
      <button
        type="button"
        onClick={isForward ? undefined : onTryBack}
        disabled={isForward}
        className={
          isForward
            ? "flex h-[40%] w-full flex-col items-center justify-center bg-black/65 px-6 text-center text-white/60"
            : "flex h-[40%] w-full cursor-pointer flex-col items-center justify-center border-b-2 border-primary/70 bg-primary/25 px-6 text-center text-white backdrop-blur-[1px]"
        }
      >
        {isForward ? (
          <span className="text-sm font-medium">Back</span>
        ) : (
          <>
            <span className="text-xs font-semibold tracking-wide text-primary uppercase">
              2 of 3
            </span>
            <span className="mt-1 font-serif text-2xl">Went too far? Tap up here to go back</span>
            <span className="mt-1 text-sm text-white/80">or swipe down</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={isForward ? onTryNext : undefined}
        disabled={!isForward}
        className={
          isForward
            ? "flex h-[60%] w-full cursor-pointer flex-col items-center justify-center border-t-2 border-primary/70 bg-primary/25 px-6 text-center text-white backdrop-blur-[1px]"
            : "flex h-[60%] w-full flex-col items-center justify-center bg-black/65 px-6 text-center text-white/60"
        }
      >
        {isForward ? (
          <>
            <span className="text-xs font-semibold tracking-wide text-primary uppercase">
              1 of 3
            </span>
            <span className="mt-1 font-serif text-2xl">
              Tap anywhere down here for the next Step
            </span>
            <span className="mt-1 text-sm text-white/80">or swipe up</span>
          </>
        ) : (
          <span className="text-sm font-medium">Next</span>
        )}
      </button>

      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={onSkip}
        className="fixed top-16 right-4 z-50"
      >
        Skip
      </Button>
    </dialog>
  )
}
