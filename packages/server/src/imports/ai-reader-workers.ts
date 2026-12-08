/**
 * Workers AI adapter for `AiReader` using Gemma 4 26B A4B (`@cf/google/gemma-4-26b-a4b-it`)
 * with reasoning disabled (`chat_template_kwargs: { enable_thinking: false }`).
 *
 * Detects Workers AI error 3036 and HTTP 429 (daily free Neurons exhausted)
 * and fails with `AiBudgetExhausted` so the Import waits until after 00:00 UTC.
 */
import { Effect, Layer } from "effect"

import {
  AiBudgetExhausted,
  AiReader,
  AiReadFailed,
  type AiReadInput,
  suggestedTags,
} from "@recipe-dock/domain"

import type { Env } from "../env.ts"

export const IMPORT_MODEL = "@cf/google/gemma-4-26b-a4b-it"

const DRAFT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["isRecipe", "recipes"],
  properties: {
    isRecipe: {
      type: "boolean",
      description:
        "False if the input is clearly not a recipe (e.g. a selfie, receipt, blank page)",
    },
    recipes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "title",
          "description",
          "yieldCount",
          "yieldNoun",
          "totalTimeMinutes",
          "ingredients",
          "steps",
          "tips",
          "suggestedTags",
          "markedSpots",
        ],
        properties: {
          title: { type: "string", description: "Recipe title in English" },
          description: { type: ["string", "null"], description: "Short summary if present" },
          yieldCount: { type: ["integer", "null"] },
          yieldNoun: { type: ["string", "null"], description: "e.g. servings, pizzas, jars" },
          totalTimeMinutes: {
            type: ["integer", "null"],
            description: "Total minutes from start to finish, only if stated or clearly implied",
          },
          ingredients: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "section",
                "name",
                "originalName",
                "englishName",
                "quantity",
                "unit",
                "note",
                "optional",
                "linkedRecipeIndex",
              ],
              properties: {
                section: { type: ["string", "null"] },
                name: {
                  type: "string",
                  description:
                    "Ingredient name in English; for untranslatable names keep the original word in brackets, e.g. 'kalonji (nigella seeds)'",
                },
                originalName: { type: ["string", "null"] },
                englishName: { type: ["string", "null"] },
                quantity: { type: ["string", "null"], description: "e.g. '1/2', '2-3'" },
                unit: { type: ["string", "null"], description: "Unit as written in English" },
                note: { type: ["string", "null"] },
                optional: { type: "boolean" },
                linkedRecipeIndex: {
                  type: ["integer", "null"],
                  description:
                    "0-based index into recipes if this ingredient is another recipe from the same page (e.g. dough, sauce, spice mix); null otherwise",
                },
              },
            },
          },
          steps: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["text", "ingredientIndices"],
              properties: {
                text: { type: "string", description: "One short instruction in English" },
                ingredientIndices: {
                  type: "array",
                  items: { type: "integer" },
                  description: "0-based indices into ingredients used in this step",
                },
              },
            },
          },
          tips: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["kind", "text", "appliesToStep"],
              properties: {
                kind: { type: "string", enum: ["do", "dont", "tip"] },
                text: { type: "string" },
                appliesToStep: {
                  type: ["integer", "null"],
                  description: "1-based step number, or null for whole recipe",
                },
              },
            },
          },
          suggestedTags: {
            type: "array",
            items: { type: "string", enum: [...suggestedTags] },
          },
          markedSpots: {
            type: "array",
            description:
              "Values you were unsure about reading (uncertain) or had to guess because the original did not say (guessed)",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["field", "index", "reason", "originalExcerpt", "originalPage"],
              properties: {
                field: {
                  type: "string",
                  enum: ["title", "yield", "totalTime", "ingredient", "step", "tip"],
                },
                index: {
                  type: ["integer", "null"],
                  description: "0-based index into ingredients, steps or tips, or null",
                },
                reason: { type: "string", enum: ["uncertain", "guessed"] },
                originalExcerpt: {
                  type: ["string", "null"],
                  description:
                    "The cut-out line or phrase from the original for uncertain spots, or null when guessed",
                },
                originalPage: {
                  type: ["integer", "null"],
                  description: "1-based page number when reading photos, else null",
                },
              },
            },
          },
        },
      },
    },
  },
} as const

const SYSTEM_PROMPT = `You are reading recipes from photos (often handwritten) or pasted notes, possibly in a language other than English.
Turn them into structured recipes in English.
Rules:
- If the input is clearly not a recipe, return {"isRecipe": false, "recipes": []}.
- Translate everything into natural English. Keep dish names that have no English equivalent (e.g. "Nihari").
- For untranslatable ingredient names, keep the original word with an English gloss in brackets (e.g. "kalonji (nigella seeds)").
- Keep quantities and units as written; do not convert units or invent quantities.
- Split the method into short Steps, one action each, in order. Link each Step to the 0-based ingredientIndices it uses.
- Pull out the author's do's, don'ts and tips, and link each to the 1-based Step it is about when there is one. Do not duplicate a Tip as a Step.
- Only suggest tags from the allowed enum list.
- If the input holds several recipes (or a dish with its own dough, sauce or spice mix), output each as its own item in "recipes". When an ingredient in one recipe is another recipe in the list, set "linkedRecipeIndex" to that recipe's 0-based index; leave it null for unrelated recipes.
- Whenever handwriting, wording or numbers are hard to read, add an entry to "markedSpots" with reason "uncertain" and the cut-out line in "originalExcerpt" (and 1-based "originalPage" for photos). Whenever you had to guess a missing value (like total time or yield), add an entry with reason "guessed" and "originalExcerpt": null.
- If several photos are given, they are in page order.
Reply only with JSON matching the schema.`

const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = ""
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

/** Detects Cloudflare Workers AI daily budget exhaustion (error 3036 or HTTP 429). */
export const isBudgetExhaustedError = (error: unknown): boolean => {
  if (error === null || error === undefined) return false
  const statusStr =
    isRecord(error) && (typeof error["status"] === "number" || typeof error["status"] === "string")
      ? ` ${error["status"]}`
      : ""
  const text =
    error instanceof Error
      ? `${error.message}${statusStr}`
      : typeof error === "string"
        ? error
        : JSON.stringify(error)
  if (/\b3036\b/.test(text) || /\b429\b/.test(text)) return true
  if (isRecord(error)) {
    if (error["status"] === 429 || error["code"] === 3036) return true
    const errors = error["errors"]
    if (Array.isArray(errors)) {
      for (const item of errors) {
        if (isRecord(item) && item["code"] === 3036) {
          return true
        }
      }
    }
  }
  return false
}

const extractRawJson = (result: unknown): string | null => {
  if (typeof result === "string") return result
  if (!isRecord(result)) return null
  const choices = result["choices"]
  if (Array.isArray(choices) && choices.length > 0) {
    const first: unknown = choices[0]
    const msg = isRecord(first) ? first["message"] : undefined
    if (isRecord(msg)) {
      if (typeof msg["content"] === "string") return msg["content"]
      if (msg["content"] !== undefined && msg["content"] !== null) {
        return JSON.stringify(msg["content"])
      }
    }
  }
  const response = result["response"]
  if (typeof response === "string") return response
  if (response !== undefined && response !== null) return JSON.stringify(response)
  return null
}

/** Deterministic local fallback used ONLY when `STAGE === "local"` and no `AI` binding exists. */
const localFallbackRead = (input: AiReadInput): string => {
  if (input.kind === "text") {
    if (/not a recipe/i.test(input.text)) {
      return JSON.stringify({ isRecipe: false, recipes: [] })
    }
    const blocks = input.text
      .split(/\r?\n\s*---\s*\r?\n/)
      .map((block) =>
        block
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0),
      )
      .filter((lines) => lines.length > 0)

    if (blocks.length === 0) {
      return JSON.stringify({ isRecipe: false, recipes: [] })
    }

    const titles = blocks.map((lines) => (lines[0] ?? "Imported recipe").slice(0, 80))

    const recipes = blocks.map((lines, recipeIdx) => {
      const title = titles[recipeIdx] ?? "Imported recipe"
      const rest = lines.slice(1)
      const markedSpots: Array<{
        field: "title" | "yield" | "totalTime" | "ingredient" | "step" | "tip"
        index: number | null
        reason: "uncertain" | "guessed"
        originalExcerpt: string | null
        originalPage: number | null
      }> = []

      const rawIngLines = rest.length > 0 ? rest.slice(0, 4) : ["main ingredient"]
      const ingredients = rawIngLines.map((line, ingIdx) => {
        const isUncertain = /\?\?/.test(line)
        const cleanName = line.replace(/\?\?/g, "").trim() || "ingredient"
        if (isUncertain) {
          markedSpots.push({
            field: "ingredient",
            index: ingIdx,
            reason: "uncertain",
            originalExcerpt: line,
            originalPage: null,
          })
        }
        const linkedIdx = titles.findIndex(
          (otherTitle, otherIdx) =>
            otherIdx !== recipeIdx && cleanName.toLowerCase().includes(otherTitle.toLowerCase()),
        )
        return {
          section: null,
          name: cleanName.slice(0, 100),
          originalName: null,
          englishName: null,
          quantity: "1",
          unit: "cup",
          note: null,
          optional: false,
          linkedRecipeIndex: linkedIdx === -1 ? null : linkedIdx,
        }
      })

      if (/\[guess:time\]/i.test(lines.join("\n"))) {
        markedSpots.push({
          field: "totalTime",
          index: null,
          reason: "guessed",
          originalExcerpt: null,
          originalPage: null,
        })
      }

      return {
        title,
        description: null,
        yieldCount: 4,
        yieldNoun: "servings",
        totalTimeMinutes: 30,
        ingredients,
        steps: [
          {
            text:
              rest.length > 0
                ? rest
                    .join(" ")
                    .replace(/\[guess:time\]/gi, "")
                    .replace(/\?\?/g, "")
                    .trim()
                    .slice(0, 200) || "Prepare and serve."
                : "Prepare and serve.",
            ingredientIndices: [0],
          },
        ],
        tips: [],
        suggestedTags: ["everyday"],
        markedSpots,
      }
    })

    return JSON.stringify({ isRecipe: true, recipes })
  }
  return JSON.stringify({
    isRecipe: true,
    recipes: [
      {
        title: "Imported photo recipe",
        description: null,
        yieldCount: 4,
        yieldNoun: "servings",
        totalTimeMinutes: 45,
        ingredients: [
          {
            section: null,
            name: "flour",
            originalName: null,
            englishName: null,
            quantity: "2",
            unit: "cups",
            note: null,
            optional: false,
            linkedRecipeIndex: null,
          },
        ],
        steps: [{ text: "Mix ingredients and bake until golden.", ingredientIndices: [0] }],
        tips: [],
        suggestedTags: ["baking"],
        markedSpots: [],
      },
    ],
  })
}

export const AiReaderLive = (env: Env) =>
  Layer.succeed(
    AiReader,
    AiReader.of({
      read: (input) => {
        if (env.AI === undefined) {
          if (env.STAGE === "local") {
            return Effect.succeed(localFallbackRead(input))
          }
          return Effect.fail(new AiReadFailed({ message: "Workers AI binding is not configured" }))
        }
        const ai = env.AI
        return Effect.tryPromise({
          try: async () => {
            const userContent =
              input.kind === "text"
                ? `Recipe notes:\n\n${input.text}`
                : [
                    {
                      type: "text",
                      text: `Recipe photo${input.photos.length > 1 ? `s (${input.photos.length} pages)` : ""}:`,
                    },
                    ...input.photos.map((photo) => ({
                      type: "image_url",
                      image_url: {
                        url: `data:${photo.contentType};base64,${bytesToBase64(photo.bytes)}`,
                        detail: "high",
                      },
                    })),
                  ]

            // Workers AI runtime accepts OpenAI-style chat completions payload for Gemma 4 26B;
            // @cloudflare/workers-types overloads lag behind newly added models.
            // oxlint-disable-next-line typescript/no-unsafe-type-assertion
            const chatAi = ai as unknown as {
              run: (model: string, payload: Record<string, unknown>) => Promise<unknown>
            }
            const result = await chatAi.run(IMPORT_MODEL, {
              messages: [
                { role: "system", content: SYSTEM_PROMPT },
                { role: "user", content: userContent },
              ],
              response_format: {
                type: "json_schema",
                json_schema: { name: "draft", schema: DRAFT_JSON_SCHEMA, strict: true },
              },
              max_completion_tokens: 8000,
              temperature: 0.2,
              chat_template_kwargs: { enable_thinking: false },
            })
            return result
          },
          catch: (error) =>
            isBudgetExhaustedError(error)
              ? new AiBudgetExhausted()
              : new AiReadFailed({
                  message: error instanceof Error ? error.message : String(error),
                }),
        }).pipe(
          Effect.flatMap((result) => {
            const raw = extractRawJson(result)
            return raw === null
              ? Effect.fail(new AiReadFailed({ message: "Empty response from Workers AI" }))
              : Effect.succeed(raw)
          }),
        )
      },
    }),
  )
