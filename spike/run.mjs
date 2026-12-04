// Throwaway spike for "Test Photo Import models on real family recipe pages".
// Usage: CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... node run.mjs <photos-dir> <out-dir>
// <photos-dir> holds one image per single-page recipe, one sub-folder per
// multi-page recipe (pages sorted by file name), or one .txt/.md file per
// recipe written as notes. Images are resized to 2048 px on the long edge with
// macOS `sips`, roughly what the phone will upload. Without the env vars it
// uses wrangler's own login (run `wrangler login` once).
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, mkdtempSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { tmpdir } from "node:os";

const [photosDir, outDir] = process.argv.slice(2);
if (!photosDir || !outDir) {
  console.error("usage: node run.mjs <inputs-dir> <out-dir>");
  process.exit(1);
}
let { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!token) {
  const cfg = readFileSync(join(process.env.HOME, "Library/Preferences/.wrangler/config/default.toml"), "utf8");
  token = cfg.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1];
  if (!token) throw new Error("no wrangler login; run `wrangler login`");
}
if (!account) {
  const r = await (await fetch("https://api.cloudflare.com/client/v4/accounts", { headers: { Authorization: `Bearer ${token}` } })).json();
  if (!r.success || r.result.length !== 1) throw new Error(`set CLOUDFLARE_ACCOUNT_ID (accounts: ${JSON.stringify(r.result?.map((a) => [a.id, a.name]) ?? r.errors)})`);
  account = r.result[0].id;
}
const only = process.env.CONFIGS?.split(",");

// Neurons per million input / output tokens (Workers AI pricing page).
const CONFIGS = [
  { id: "gemma-off", model: "@cf/google/gemma-4-26b-a4b-it", price: [9091, 27273], extra: { chat_template_kwargs: { enable_thinking: false } } },
  { id: "gemma-on", model: "@cf/google/gemma-4-26b-a4b-it", price: [9091, 27273], extra: { chat_template_kwargs: { enable_thinking: true } } },
  { id: "qwen-low", model: "@cf/qwen/qwen3.8-27b", price: [40909, 290909], extra: { reasoning_effort: "low" } },
].filter((c) => !only || only.includes(c.id));

const RECIPE = {
  type: "object",
  additionalProperties: false,
  required: ["title", "isComponent", "servings", "totalTimeMinutes", "ingredients", "steps", "tips", "equipment", "notes"],
  properties: {
    title: { type: "string", description: "Recipe title in English" },
    isComponent: { type: "boolean", description: "True if this is a mix, sauce or base meant to be used inside other dishes (e.g. a spice masala)" },
    servings: { type: ["string", "null"] },
    totalTimeMinutes: { type: ["integer", "null"], description: "Only if stated or clearly implied" },
    ingredients: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["section", "name", "quantity", "unit", "original", "uncertain"],
        properties: {
          section: { type: ["string", "null"], description: "Sub-heading the ingredient sits under, e.g. 'Chutney'; null if none" },
          name: { type: "string", description: "English name" },
          quantity: { type: ["string", "null"], description: "As written, e.g. '1/2', '2-3'; null if none" },
          unit: { type: ["string", "null"], description: "As written, translated to English; null if none" },
          original: { type: "string", description: "The line exactly as written, in the original script" },
          uncertain: { type: "boolean", description: "True if any part was hard to read or guessed" },
        },
      },
    },
    steps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "uncertain"],
        properties: { text: { type: "string", description: "One short instruction in English" }, uncertain: { type: "boolean" } },
      },
    },
    tips: {
      type: "array",
      description: "Do's, don'ts and tips the author gives (e.g. 'Don't overcook the chicken')",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "text", "appliesToStep"],
        properties: {
          kind: { type: "string", enum: ["do", "dont", "tip"] },
          text: { type: "string" },
          appliesToStep: { type: ["integer", "null"], description: "1-based number of the Step it belongs to, or null if it applies to the whole recipe" },
        },
      },
    },
    equipment: { type: "array", items: { type: "string" }, description: "Tools or dishes the page says are needed" },
    notes: { type: ["string", "null"], description: "Anything else worth keeping that is not an Ingredient, Step or tip" },
  },
};

const DRAFT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sourceLanguage", "recipes", "uncertainties"],
  properties: {
    sourceLanguage: { type: "string", description: "Language(s) the input is written in, e.g. 'Urdu'" },
    recipes: { type: "array", items: RECIPE, description: "Usually one; several if the input clearly holds separate recipes" },
    uncertainties: { type: "array", items: { type: "string" }, description: "Each illegible word or guess, quoted in the original script, with what you assumed" },
  },
};

const PROMPT = `You are reading recipes, either a photo (often handwritten) or typed notes, possibly in a language other than English.
Turn them into structured recipes in English.
Rules:
- Translate everything into natural English. Keep dish names that have no English equivalent (e.g. "Nihari").
- Keep quantities and units exactly as written; do not convert units or invent quantities.
- Split the method into short Steps, one action each, in the order written. A recipe may have no Steps (e.g. a spice mix that is only a list).
- One input may hold several separate recipes; return each. Sub-parts of one dish (a sauce, a dough) stay in one recipe as ingredient sections.
- Pull out the author's do's, don'ts and tips, and link each to the Step it is about when there is one.
- Never silently guess. If a word, number or unit is hard to read, give your best reading, set uncertain to true, and list it in uncertainties.
- If several pages are given, they are in page order. A page may be cut off; do not invent the missing part, mention it in notes.
- Notes may be loose, abbreviated or out of order; still produce clean Ingredients and Steps, and flag what you had to infer.
Reply only with JSON matching the schema.`;

function listInputs(dir) {
  const isImg = (f) => /\.(jpe?g|png|heic|webp)$/i.test(f);
  const isText = (f) => /\.(txt|md)$/i.test(f);
  return readdirSync(dir)
    .filter((f) => !f.startsWith("."))
    .sort()
    .flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) {
        const pages = readdirSync(p).filter(isImg).sort().map((x) => join(p, x));
        return pages.length ? [{ name: f, pages }] : [];
      }
      if (isText(f)) return [{ name: basename(f, extname(f)), pages: [p], text: readFileSync(p, "utf8") }];
      return isImg(f) ? [{ name: basename(f, extname(f)), pages: [p] }] : [];
    });
}

const tmp = mkdtempSync(join(tmpdir(), "rd-spike-"));
function toDataUrl(path, i) {
  const out = join(tmp, `${basename(path, extname(path))}-${i}.jpg`);
  execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "85", "-Z", "2048", path, "--out", out], { stdio: "ignore" });
  const buf = readFileSync(out);
  return { url: `data:image/jpeg;base64,${buf.toString("base64")}`, bytes: buf.length };
}

async function run(config, images, text) {
  const body = {
    messages: [
      { role: "system", content: PROMPT },
      {
        role: "user",
        content: text
          ? `Recipe notes:\n\n${text}`
          : [
              { type: "text", text: `Recipe photo${images.length > 1 ? `s (${images.length} pages)` : ""}:` },
              ...images.map((img) => ({ type: "image_url", image_url: { url: img.url, detail: "high" } })),
            ],
      },
    ],
    response_format: { type: "json_schema", json_schema: { name: "draft", schema: DRAFT_SCHEMA, strict: true } },
    max_completion_tokens: 8000,
    temperature: 0.2,
    ...config.extra,
  };
  const started = performance.now();
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${config.model}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const latencyMs = Math.round(performance.now() - started);
  const json = await res.json().catch(() => ({}));
  const result = json.result ?? {};
  const raw = result.choices?.[0]?.message?.content ?? result.response;
  const usage = result.usage ?? {};
  const inTok = usage.prompt_tokens ?? null;
  const outTok = usage.completion_tokens ?? null;
  const neurons = inTok == null ? null : Math.round((inTok * config.price[0] + outTok * config.price[1]) / 1e6);
  let draft = null;
  let parseError = null;
  try {
    draft = typeof raw === "string" ? JSON.parse(raw) : raw ?? null;
  } catch (e) {
    parseError = String(e);
  }
  return { ok: res.ok && !!draft, status: res.status, errors: json.errors, latencyMs, inTok, outTok, neurons, parseError, draft, raw };
}

function renderDraft(d) {
  if (!d) return "_no draft_";
  const flag = (u) => (u ? " ⚠" : "");
  const one = (r) => {
    let sec;
    const ing = (r.ingredients ?? []).flatMap((i) => {
      const head = i.section !== sec ? [(sec = i.section) ? `- _${sec}_` : ""] : [];
      return [...head.filter(Boolean), `- ${[i.quantity, i.unit, i.name].filter(Boolean).join(" ")}${flag(i.uncertain)}  \`${i.original}\``];
    });
    return [
      `**${r.title}**${r.isComponent ? " (component)" : ""} (servings ${r.servings ?? "-"}; total ${r.totalTimeMinutes ?? "-"} min)`,
      "", "Ingredients:", ...ing, "", "Steps:",
      ...(r.steps ?? []).map((s, n) => `${n + 1}. ${s.text}${flag(s.uncertain)}`),
      ...(r.tips?.length ? ["", "Tips:", ...r.tips.map((t) => `- [${t.kind}${t.appliesToStep ? ` → step ${t.appliesToStep}` : ""}] ${t.text}`)] : []),
      r.equipment?.length ? `\nEquipment: ${r.equipment.join(", ")}` : "",
      r.notes ? `\nNotes: ${r.notes}` : "",
    ].join("\n");
  };
  return [`From ${d.sourceLanguage}; ${d.recipes?.length ?? 0} recipe(s)`, ...(d.recipes ?? []).map(one), d.uncertainties?.length ? `Uncertainties: ${d.uncertainties.join("; ")}` : ""].join("\n\n");
}

mkdirSync(outDir, { recursive: true });
const inputs = listInputs(photosDir);
if (!inputs.length) throw new Error(`no images in ${photosDir}`);
const rows = [];
let sheet = "# Photo Import spike: review sheet\n\nScore each run 0-5 for Ingredients, Steps and translation (5 = nothing to fix). ⚠ = model flagged uncertain.\n";

for (const input of inputs) {
  const images = input.text ? [] : input.pages.map(toDataUrl);
  sheet += input.text
    ? `\n## ${input.name} (text notes)\n\n\`\`\`\n${input.text.trim()}\n\`\`\`\n`
    : `\n## ${input.name} (${input.pages.length} page${input.pages.length > 1 ? "s" : ""})\n`;
  for (const config of CONFIGS) {
    process.stdout.write(`${input.name} / ${config.id} ... `);
    let r = await run(config, images, input.text);
    let attempts = 1;
    if (!r.ok) {
      r = await run(config, images, input.text);
      attempts = 2;
    }
    console.log(r.ok ? `${r.latencyMs} ms, ${r.inTok}+${r.outTok} tok, ~${r.neurons} Neurons` : `FAILED ${r.status} ${JSON.stringify(r.errors ?? r.parseError)}`);
    writeFileSync(join(outDir, `${input.name}.${config.id}.json`), JSON.stringify({ input: input.pages.map((p) => basename(p)), config, attempts, ...r }, null, 2));
    rows.push({ recipe: input.name, kind: input.text ? "text" : "photo", pages: input.pages.length, imageKB: Math.round(images.reduce((a, i) => a + i.bytes, 0) / 1024), config: config.id, attempts, ...r });
    sheet += `\n### ${config.id}: ${r.ok ? `${(r.latencyMs / 1000).toFixed(1)} s, ${r.inTok} in + ${r.outTok} out tokens, ~${r.neurons} Neurons, ${attempts} attempt(s)` : `FAILED (${r.status})`}\n\n${renderDraft(r.draft)}\n\nScores: Ingredients _/5, Steps _/5, Translation _/5. Comments:\n`;
  }
}

const cols = ["recipe", "kind", "pages", "imageKB", "config", "ok", "attempts", "latencyMs", "inTok", "outTok", "neurons"];
writeFileSync(join(outDir, "metrics.csv"), [cols.join(","), ...rows.map((r) => cols.map((c) => r[c]).join(","))].join("\n") + "\n");
writeFileSync(join(outDir, "review.md"), sheet);
console.log(`\nWrote ${join(outDir, "metrics.csv")} and ${join(outDir, "review.md")}`);
