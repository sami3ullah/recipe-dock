/** Small circular progress ring for "x of y Ingredients ready". */
export const ReadyRing = ({ ready, total }: { readonly ready: number; readonly total: number }) => {
  const radius = 12
  const circumference = 2 * Math.PI * radius
  const ratio = total <= 0 ? 0 : Math.min(1, Math.max(0, ready / total))
  const offset = circumference * (1 - ratio)

  return (
    <svg viewBox="0 0 30 30" className="size-7 shrink-0" aria-hidden="true">
      <circle
        cx="15"
        cy="15"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeWidth="3.5"
      />
      <circle
        cx="15"
        cy="15"
        r={radius}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform="rotate(-90 15 15)"
        className="transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
      />
    </svg>
  )
}
