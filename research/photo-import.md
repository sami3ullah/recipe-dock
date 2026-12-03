# Research: Photo Import on Workers AI (free tier)

Ticket: [#5](https://github.com/sami3ullah/recipe-dock/issues/5). Researched 2026-12-03 from primary sources (Cloudflare docs, model cards, Google AI Studio docs). Doc dates are given where the page publishes one. Nothing was run against a live account, so quality and latency are **not measured**; see "Open risks".

## Answer in short

- **Yes on paper, unproven on handwriting.** Workers AI has several free-tier vision models that accept OpenAI-style image input and JSON Schema output. The best fit is `@cf/google/gemma-4-26b-a4b-it`: cheapest capable vision model, 256k context, function calling, `response_format: json_schema`, and a model card that claims multilingual OCR and handwriting recognition across 140+ pretraining languages.
- **Free tier budget:** 10,000 Neurons/day per account. A one-page Photo Import on Gemma 4 costs roughly 35 Neurons (reasoning off) to 75 Neurons (reasoning on), so roughly **130 to 280 imports per day per account**, shared by all Members. Multi-page imports cost proportionally more.
- **Recommendation:** Gemma 4 26B A4B as primary, `@cf/qwen/qwen3.8-27b` (reasoning low) as an in-platform fallback, using `createAI` from `agents/models/ai-sdk` (not the deprecated `workers-ai-provider`). Do not use the Gemini free tier as fallback (it trains on content, allows human review, and is forbidden for apps serving EEA/UK/Swiss users); if an external fallback is needed, use a paid Gemini Flash-Lite tier. Run a small quality spike with real Urdu/Arabic/Turkish/German handwritten pages before #15 is grilled to a close.

## 1. Which Workers AI models can read images and return structured JSON

Free-tier eligibility: these models require a paid billing method and are therefore **out** for the free plan: kimi-k2.6, kimi-k2.7-code, glm-5.2, glm-5.3, glm-5.3-flash, deepseek-v4-flash-0731, deepseek-v4.1-flash-1017, deepseek-v4-pro-0813, inkling-2-small ([pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), modified 2026-11-18). Paid-only models also get a lower 20 req/min limit ([limits](https://developers.cloudflare.com/workers-ai/platform/limits/), modified 2026-09-17).

Free-tier vision candidates (prices from the pricing page; capability tags from each model page):

| Model | Neurons per M input / output tokens | Vision | Structured output | Languages (provider claim) | Verdict |
|---|---|---|---|---|---|
| `@cf/google/gemma-4-26b-a4b-it` | 9,091 / 27,273 | Yes | `response_format` json_schema, function calling | 140+ pretrained, 35+ out of the box; "OCR (including multilingual), handwriting recognition" | **Primary** |
| `@cf/qwen/qwen3.8-27b` | 40,909 / 290,909 | Yes | `response_format` json_schema, function calling; reasoning `low`/`medium`/`xhigh` (default xhigh) | No language list on the official card; OmniDocBench 1.5 score 91.1 | **Fallback** (expensive output) |
| `@cf/meta/llama-4-scout-17b-16e-instruct` | 24,545 / 77,273 | Yes | `guided_json` / `response_format` | 12 languages (Arabic, English, French, German, Hindi, ...); **no Urdu or Turkish** | Weaker fit |
| `@cf/mistralai/mistral-small-3.1-24b-instruct` | 31,876 / 50,488 | Described as vision-capable, but the Workers AI page does **not** carry the Vision tag | `guided_json` | not checked | Unclear, skip |
| `@cf/meta/llama-3.2-11b-vision-instruct` | 4,410 / 61,493 | Yes | none listed | "for image+text applications, English is the only language supported" | **Out** |
| `@cf/moondream/moondream3.1-9B-A2B` | 27,273 / 90,909 | Yes | task API (query/caption/point/detect), no JSON schema | not stated | **Out** |
| `@cf/llava-hf/llava-1.5-7b-hf` | - | Beta | - | - | **Out** |

`@cf/google/gemma-3-12b-it` is still on the pricing page but its model page now returns 404, so treat it as retired.

Sources: model pages for [gemma-4-26b-a4b-it](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/), [qwen3.8-27b](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/), [llama-4-scout](https://developers.cloudflare.com/workers-ai/models/llama-4-scout-17b-16e-instruct/), [mistral-small-3.1](https://developers.cloudflare.com/workers-ai/models/mistral-small-3.1-24b-instruct/), [llama-3.2-11b-vision](https://developers.cloudflare.com/workers-ai/models/llama-3.2-11b-vision-instruct/), [moondream3.1](https://developers.cloudflare.com/workers-ai/models/moondream3.1-9B-A2B/); input schemas such as [gemma-4 sync-input.json](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/sync-input.json).

### Input shape (matters for multi-page)

Gemma 4 and Qwen 3.8 take OpenAI-style messages whose `content` is an array of parts of type `text`, `image_url` (with `detail: auto|low|high`), `video_url`, `input_audio` or `file`. So **several photos can go in one request** as several `image_url` parts, and the model returns one Draft. `response_format` supports `{ type: "json_schema", json_schema: { name, schema, strict } }` ([gemma-4 sync-input.json](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/sync-input.json)).

### JSON Mode caveats

From [JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) (modified 2026-09-14): Workers AI "can't guarantee that the model responds according to the requested JSON Schema"; on failure it returns the error `JSON Mode couldn't be met`, and JSON Mode does not support streaming. That page's "supported models" list is stale (older text models only), but the per-model schemas above expose `response_format`. Plan for validation plus one retry.

## 2. Handwriting and non-English / non-Latin scripts

- **Gemma 4** ([model card](https://gemma.ai/models/gemma-4/model-card/)): "Out-of-the-box support for 35+ languages, pre-trained on 140+ languages"; vision includes "OCR (including multilingual), handwriting recognition", "Document/PDF parsing"; images at "variable aspect ratios and resolutions"; visual token budgets of 70, 140, 280, 560 or 1120 tokens per image, with higher budgets advised "for tasks like OCR, document parsing, or reading small text". 26B A4B scores OmniDocBench 1.5 edit distance 0.149 (lower is better). No per-language OCR numbers are published, so Urdu (Nastaliq) handwriting in particular is unverified.
- **Qwen 3.8 27B** ([official card](https://huggingface.co/Qwen/Qwen3.8-27B), released Aug 2026, Apache-2.0): "Native support for image and video understanding, from STEM diagrams and documents"; OmniDocBench 1.5 = 91.1. No language list and no handwriting claim.
- **Llama 4 Scout** ([model card](https://github.com/meta-llama/llama-models/blob/main/models/llama4/MODEL_CARD.md)): supported languages are Arabic, English, French, German, Hindi, Indonesian, Italian, Portuguese, Spanish, Tagalog, Thai, Vietnamese. DocVQA 94.4 (ANLS). Urdu and Turkish are outside the supported list.
- **Llama 3.2 11B Vision** ([model card](https://github.com/meta-llama/llama-models/blob/main/models/llama3_2/MODEL_CARD_VISION.md)): "for image+text applications, English is the only language supported."

Translation to English can be done in the same call (the instruction asks for English output). The Recipe shape (title, Ingredients with quantity/unit, Steps) is simple enough for one schema.

Whether Workers AI maps `image_url.detail` onto Gemma's 1120-token budget is **not documented**; the spike should check `usage.prompt_tokens` for one photo.

## 3. Cost per Photo Import and imports per day

Free allocation: **10,000 Neurons per day**, reset at 00:00 UTC; Workers Free cannot go over it, Workers Paid pays $0.011 per 1,000 Neurons above it ([pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)). On Workers Free, requests simply fail once the allocation is used, which is a natural spending cap.

Estimate assumptions (not measured): 600 tokens of instructions and schema; 1,120 image tokens per photo for Gemma 4 and about 1,500 for the others (their image tokenisation is not published on Workers AI); 700 output tokens for a translated one-page Draft; reasoning adds about 1,500 output tokens when on.

| Model, one page | Neurons per import | Imports per day on 10,000 Neurons |
|---|---|---|
| Gemma 4 26B A4B, reasoning off | ~35 | ~285 |
| Gemma 4 26B A4B, reasoning on | ~75 | ~130 |
| Gemma 4 26B A4B, 3 pages, reasoning off (1,200 out) | ~70 | ~145 |
| Llama 4 Scout | ~105 | ~95 |
| Qwen 3.8 27B, reasoning low (~700 out) | ~290 | ~34 |
| Qwen 3.8 27B, default xhigh (~3,000 out) | ~960 | ~10 |

The allocation is per Cloudflare account, so it is shared across all Members; a per-Member daily limit (for #15) should be sized from these figures after the spike measures real token counts.

## 4. Latency

Cloudflare publishes no latency figures for these models. Gemma 4 26B A4B is a mixture-of-experts model with about 4B active parameters, which usually means fast generation, but expect a one-page import in the range of several seconds to tens of seconds (an inference, not a measurement). Reasoning modes add substantially. The text-generation rate limit is 300 req/min for non-paid models ([limits](https://developers.cloudflare.com/workers-ai/platform/limits/)), far above Recipe Dock's needs. Because latency is long and variable, #15 should assume Photo Import runs in the background rather than inside a request the Member waits on.

## 5. Vercel AI SDK

- `workers-ai-provider` is **deprecated**. Use `createAI` from `agents/models/ai-sdk`, which needs `ai@^7` and `@ai-sdk/provider@^4` ([Workers AI: Vercel AI SDK](https://developers.cloudflare.com/workers-ai/configuration/ai-sdk/), modified 2026-10-21).
- It returns a full AI SDK provider, so `generateText` with `Output.object({ schema })` (Zod) gives typed structured output ([AI SDK provider reference](https://developers.cloudflare.com/agents/models/ai-sdk/), modified 2026-11-27).
- Useful options: `retries` `{ maxAttempts (1-5), retryDelayMs, backoff }`; `fallback` (ordered list of models tried if the primary fails before producing output, mixing Workers AI ids and AI Gateway catalog ids); `reasoningEffort` (`null` turns reasoning off); `requestTimeoutMs`; errors are `CloudflareAIError` with a `code` such as `rate-limit`, and `isRetryable` feeds the AI SDK retry loop.
- Requests go through AI Gateway (gateway `default` is auto-created). `collectLog` controls whether the gateway stores request and response; set it to `false` so Original Photos are not retained in gateway logs.

Fit with the stack: Effect can wrap the call, but the provider already handles retry and fallback, so Effect only needs to own schema validation and the overall import workflow.

## 6. Multi-page recipes

Supported by the input format: one request with several `image_url` parts (section 1). Cost scales with image tokens per page (about 10 Neurons per extra page on Gemma 4 plus extra output). Context windows (256k Gemma 4, 262k Qwen 3.8) are not a constraint. A sensible cap is a handful of pages per import, decided in #15.

## 7. Privacy (Workers AI)

[Data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/) (modified 2026-10-16): zero data retention for standard inference, "Cloudflare does not use Customer Content processed by Workers AI to train AI models", and content stored only when you choose storage (R2, AI Gateway logging or caching, batch). All candidate model pages carry the "Zero data retention" tag. Good fit for family recipes and Original Photos.

## 8. Fallback outside Workers AI

**Google Gemini API** is the most capable obvious option, but its free tier is a poor fit:

- Free tier exists for Gemini 3.8 Flash, 3.6 Flash, 3 Flash Preview, 3.5 Flash-Lite, 3.1 Flash-Lite, 2.5 Flash-Lite, and free-tier content **is used to improve Google products**; paid-tier content is not ([pricing](https://aistudio.google.com/docs/pricing)).
- [Terms](https://aistudio.google.com/docs/terms) (effective 2026-03-23): on Unpaid Services "human reviewers may read, annotate, and process your API input and output" and "Do not submit sensitive, confidential, or personal information". "You may use only Paid Services when making API Clients available to users in the European Economic Area", Switzerland or the UK. Users must be 18+.
- Free-tier rate limits are per project and shown in the AI Studio dashboard, not on the public page ([rate limits](https://aistudio.google.com/docs/rate-limits)).
- Paid Flash-Lite is cheap: Gemini 3.1 Flash-Lite $0.25/M input, $1.50/M output; 2.5 Flash-Lite $0.10/$0.40 ([pricing](https://aistudio.google.com/docs/pricing)). At the token counts above, that is well under one US cent per import.

So: if Workers AI quality is poor, the robust fallback is a **paid** Gemini Flash-Lite (or Flash) model, reached through the same `createAI` provider as an AI Gateway catalog model in the `fallback` list. That breaks the "free plan only" given, so it is a product decision, not a default.

## Open risks / what the spike must answer

1. Real handwriting quality per script (Urdu Nastaliq, Arabic, Turkish, German Kurrent if relevant) on Gemma 4 vs Qwen 3.8. No primary source gives per-language handwriting accuracy.
2. Real token counts per photo (`usage` in the response) to replace the estimates in section 3.
3. Real latency per page.
4. How often `JSON Mode couldn't be met` occurs with the Recipe schema.
