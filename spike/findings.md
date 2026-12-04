# Import model spike (2026-12-04)

Throwaway branch for "Test import models on real family recipe pages and notes". Never merged. Photos and full Drafts are kept out because the repo is public; `metrics.csv` has every run, `run.mjs` is the script (Workers AI REST, wrangler OAuth login, JSON Schema output, one retry).

## Inputs

Six real items from the owner: two phone screenshots of typed recipes (Kung Pao pasta, ingredients only; kebab plus chutney, cut off), a photo of a printed school worksheet holding three recipes plus equipment lists and a handwritten addition, a photo of a handwritten Urdu Biryani Masala (a spice mix: Ingredients only), and two text notes (a long multi-part pizza recipe and a sandwich recipe with a "my secrets" do's and don'ts list).

## Results by setup

**Gemma 4 26B, reasoning on:** unusable. Hit the 8,000-token output cap twice on a one-page screenshot, no Draft, ~450 Neurons and ~3 minutes wasted.

**Gemma 4 26B, reasoning off** (all six inputs):
- Text notes: very good. Sandwich: every quantity, 14 clean Steps, all six do's and don'ts extracted and linked to the right Step. Pizza: split into 6 component recipes (dough, sauce, chicken, toppings, cheese, assembly), tips mostly well linked, but some don'ts labelled "do" and "Note:" lines duplicated as both Step and tip.
- Typed screenshots: quantities and units copied exactly, but it invented section headings, an ingredient row and a title, and flagged none of it.
- Printed worksheet: split into the three recipes correctly, but dropped the last two Cake Steps, missed the handwritten "vanilla essence", invented "1cm", and attached equipment lists to the wrong recipes.
- Urdu handwriting: 4 of 10 lines wrong (½ read as 1½ three times; garlic read as lemon, with the wrong word written into the "original" field). Only 1 error flagged. Correctly marked as a component.
- 3 of 6 needed the retry (first attempt failed). One page: 19-57 s, 28-72 Neurons. Long text: 114 s, 177 Neurons.
- Gemma's input was 575 tokens per photo regardless of the photo, versus 2,633 for Qwen. Likely Workers AI gives Gemma a small image budget, which would explain the misreads. Untested.

**Qwen 3.8 27B, reasoning low** (worksheet and Urdu only, to save Neurons):
- Worksheet: near perfect. All Steps, vanilla essence included and flagged, nothing invented, equipment correctly left out.
- Urdu: every quantity and the Urdu script copied right, honest uncertainty flags, but basic spice names left untranslated or mistranslated (cinnamon, cardamom, cloves as "Daryachini/Alabichi/Log"; black pepper as "red clay powder"), title "Biryani" instead of "Biryani Masala", not marked as a component.
- 50-79 s and 790-1,012 Neurons per page: about 10 imports per day for the whole free account.

## What this means for import

1. Text import works on Gemma (reasoning off) at ~50-180 Neurons.
2. No free Workers AI model reads handwritten Urdu reliably. Gemma is cheap but misreads quantities silently; Qwen reads accurately but translates poorly and costs ~15x more.
3. Uncertainty flags are not trustworthy on Gemma, so every imported Draft needs owner review against the Original Photo or original text.
4. One input can hold several recipes, or one recipe in several component parts; the import flow has to handle that.
5. Latency of 20-115 s confirms import must run in the background.
6. Expect JSON failures: about half of Gemma's first attempts failed and needed a retry.
