import { Drawing, type Technique } from "@recipe-dock/ui/components/drawing"
import type { CSSProperties } from "react"

type WithVars = CSSProperties & Record<`--${string}`, string>

/** [drawing, x %, y %, width px, rotation deg, desktop only] from the chosen "scattered" layout (#28). */
const layout: ReadonlyArray<readonly [Technique, number, number, number, number, boolean]> = [
  ["pot", 12, 13, 120, -8, false],
  ["knife", 86, 11, 124, 10, false],
  ["bowl", 11, 88, 128, 6, false],
  ["pan", 87, 89, 132, -10, false],
  ["sprinkle", 52, 95, 104, 0, false],
  ["roll", 8, 46, 150, -6, true],
  ["oven", 92, 44, 128, 8, true],
  ["grate", 16, 31, 92, 12, true],
  ["pour", 85, 30, 112, -12, true],
  ["blend", 22, 72, 96, -10, true],
  ["fridge", 79, 70, 90, 6, true],
  ["plate", 38, 8, 104, 0, true],
  ["wait", 63, 8, 76, 14, true],
]

const doodleStyle = (x: number, y: number, width: number, rotation: number): WithVars => ({
  left: `${x}%`,
  top: `${y}%`,
  "--w": `${width}px`,
  "--r": `${rotation}deg`,
})

/**
 * Faint technique drawings scattered round the opening section: 5 on phone in
 * bands above and below the text, 13 on desktop round the headline. They loop
 * gently and stay still under `prefers-reduced-motion`.
 */
export const Doodles = () => (
  <div data-slot="doodles" className="lp-doodles" aria-hidden="true">
    {layout.map(([technique, x, y, width, rotation, wide]) => (
      <div
        key={technique}
        className={wide ? "lp-doodle hidden md:block" : "lp-doodle"}
        style={doodleStyle(x, y, width, rotation)}
      >
        <Drawing technique={technique} className="block h-auto w-full [--d-w:2.8]" />
      </div>
    ))}
  </div>
)
