import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { describe, it } from "node:test"

const repoRoot = resolve(import.meta.dirname, "../..")
const oxlintBin = join(repoRoot, "node_modules/.bin/oxlint")
const pluginPath = join(repoRoot, "tools/oxlint-plugin/index.mjs")

const lintFixture = (filename, source, rules) => {
  const dir = mkdtempSync(join(tmpdir(), "oxlint-recipe-dock-"))
  try {
    const configPath = join(dir, ".oxlintrc.json")
    const targetPath = join(dir, filename)
    writeFileSync(
      configPath,
      JSON.stringify({
        jsPlugins: [pluginPath],
        rules,
      }),
    )
    writeFileSync(targetPath, source)

    let stdout = ""
    try {
      stdout = execFileSync(oxlintBin, ["--config", configPath, "--format", "json", targetPath], {
        encoding: "utf8",
      })
    } catch (error) {
      stdout = error.stdout ?? ""
    }
    const parsed = JSON.parse(stdout)
    return parsed.diagnostics ?? []
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe("recipe-dock oxlint plugin", () => {
  it("flags global key listeners and allows element listeners or non-key events", () => {
    const diagnostics = lintFixture(
      "keys.ts",
      `
        window.addEventListener("keydown", () => {})
        document.addEventListener("keyup", () => {})
        window.addEventListener("keypress", () => {})
        const el = document.createElement("div")
        el.addEventListener("keydown", () => {})
        window.addEventListener("resize", () => {})
        document.addEventListener("mousedown", () => {})
      `,
      { "recipe-dock/no-global-key-listener": "error" },
    )
    assert.equal(diagnostics.length, 3)
    assert.ok(diagnostics.every((d) => d.code === "recipe-dock(no-global-key-listener)"))
  })

  it("flags hand-rolled overlay/widget ARIA roles and allows non-widget roles", () => {
    const diagnostics = lintFixture(
      "roles.tsx",
      `
        export const Bad = () => (
          <div>
            <div role="menu" />
            <div role="menuitem" />
            <div role="dialog" />
            <div role="listbox" />
            <div role="tablist" />
            <button role="tab" />
            <div role="tabpanel" />
            <p role="alert" />
            <output role="status" />
          </div>
        )
      `,
      { "recipe-dock/no-hand-rolled-aria-widget": "error" },
    )
    assert.equal(diagnostics.length, 7)
    assert.ok(diagnostics.every((d) => d.code === "recipe-dock(no-hand-rolled-aria-widget)"))
  })

  it("flags side effects inside React state updaters and ignores timers or pure updaters", () => {
    const diagnostics = lintFixture(
      "updaters.ts",
      `
        declare const setItems: (u: (prev: string[]) => string[]) => void
        declare const setOther: (v: number) => void
        declare const navigate: (to: string) => void
        declare const file: Blob

        setItems((prev) => {
          const url = URL.createObjectURL(file)
          URL.revokeObjectURL(url)
          history.pushState(null, "", "/a")
          window.history.replaceState(null, "", "/b")
          localStorage.setItem("k", "v")
          sessionStorage.removeItem("k")
          setOther(1)
          navigate("/home")
          return [...prev, url]
        })

        // Valid cases: pure updater, storage reads, nested closures, and built-in timers
        setItems((prev) => {
          const cached = localStorage.getItem("k")
          const later = () => {
            setOther(3)
            navigate("/later")
          }
          void later
          return cached ? [...prev, cached] : prev
        })
        setItems((prev) => [...prev, "ok"])
        setTimeout(() => setOther(2), 100)
        setInterval(() => setItems((p) => p), 1000)
      `,
      { "recipe-dock/pure-state-updater": "error" },
    )
    assert.equal(diagnostics.length, 8)
    assert.ok(diagnostics.every((d) => d.code === "recipe-dock(pure-state-updater)"))
  })

  it("requires tabIndex={-1} and aria-hidden='true' on sr-only file inputs", () => {
    const diagnostics = lintFixture(
      "file-inputs.tsx",
      `
        declare const cn: (...args: string[]) => string
        export const Inputs = () => (
          <>
            <input type="file" className="sr-only" />
            <input type="file" className="sr-only" tabIndex={-1} />
            <input type="file" className={cn("sr-only", "extra")} aria-hidden="true" />
            <input type="file" className="sr-only" tabIndex={-1} aria-hidden="true" />
            <input type="file" className="absolute inset-0 opacity-0" />
            <input type="text" className="sr-only" />
          </>
        )
      `,
      { "recipe-dock/sr-only-file-input-a11y": "error" },
    )
    assert.equal(diagnostics.length, 3)
    assert.ok(diagnostics.every((d) => d.code === "recipe-dock(sr-only-file-input-a11y)"))
  })

  it("requires explicit concurrency option on Effect.all()", () => {
    const diagnostics = lintFixture(
      "server.ts",
      `
        declare const Effect: { all: (xs: unknown[], opts?: Record<string, unknown>) => unknown }
        declare const opts: Record<string, unknown>
        Effect.all([1, 2])
        Effect.all([1, 2], { discard: true })
        Effect.all([1, 2], { concurrency: "unbounded" })
        Effect.all([1, 2], { concurrency: 4 })
        Effect.all([1, 2], { ...opts })
      `,
      { "recipe-dock/require-effect-all-concurrency": "error" },
    )
    assert.equal(diagnostics.length, 2)
    assert.ok(diagnostics.every((d) => d.code === "recipe-dock(require-effect-all-concurrency)"))
  })
})
