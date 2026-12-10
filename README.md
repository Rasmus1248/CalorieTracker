# Calorie Tracker

A free, local-first, offline calorie tracker (installable PWA). No accounts, no server, no paywalls.

```bash
npm install
npm run dev      # develop
npm test         # calculation tests
npm run build    # production build (service worker included) -> dist/
```

## Profile & goals
First launch asks for sex, age, height, weight, training frequency and a **goal weight + timeframe**. Required calories are
`TDEE + (goal − current) × 7700 / days left`, recomputed from your current weight trend every day, so cutting lowers and bulking raises targets.
Pace is limited to 1 %/week body weight when cutting (never below 1500/1200 kcal) and 0.5 %/week when bulking, with a realistic date shown.
Daily targets are split into suggested amounts per meal (editable % in Profile). Past days are one tap away in the calendar bar on Today.

## My foods
The **Foods** tab is your own database: add foods that are missing (per 100 g, 100 ml or per portion, with slice/piece sizes, brand, barcode), edit or delete them, star favourites, or make an editable copy of any NEVO / Open Food Facts / USDA food (originals stay unchanged). Duplicate barcodes are blocked and calories are sanity-checked against the macros. Past log entries keep their own snapshot, so edits never change history.

## Recipe builder
Recipes → **+ Build your own**: search or 📷 scan any food (NEVO, your own, favourites, online), set grams, and the nutrition is summed live. Pick the meal and it suggests how many equal servings (and grams each) land closest to that meal's calorie/protein target, plus the exact grams of the finished dish for the target kcal; enter the cooked weight to account for water loss. Logging a recipe lets you enter **grams of the finished dish**; nutrients are the dish's average per 100 g × your amount (chips for 1 serving, ½, 2, or your meal target). Saved recipes show up as one-tap rows when logging (repeating your last amount), and can be edited later. AI-generated recipes can be opened in the same builder ("Edit & portion").

## Dry → cooked
Foods tab (or the logging screen) → **🍚 Dry → cooked**: pick the dry/raw food, enter the dry grams you cooked and the cooked weight. It creates a cooked food with the same total nutrients spread over the new weight (e.g. 100 g dry rice → 300 g cooked = ⅓ of the density), then you just log how many grams of cooked food you ate. Works for foods that lose weight too (raw meat).

## Fast logging
- **Recent / favourite foods log with one tap** using the last portion you used (Undo toast, ✎ to change the portion).
- Search is local-first and instant; online search (Open Food Facts, USDA) only runs when you press the button.
- Portion sheet is pre-filled and auto-focused; Enter adds. Portions: grams or custom slice/piece sizes per food.
- 📷 barcode scan (native BarcodeDetector, ZXing fallback) → Open Food Facts → cached locally.

## Data model (IndexedDB via Dexie)
`foods` · `entries` · `recipes` (also used as saved meals) · `weights` · `settings` — separate stores.
Each log entry stores a **snapshot** of kcal/protein/fat/carbs, so editing a food never rewrites history.
CSV export (log, weight, foods) is in Settings.

## Calculations (`src/lib/calc.ts`, tested)
- TDEE = (10W + 6.25H − 5A + S) · f
- P = ppk · W (1.6–2.2, slider) · F = pct · kcal / 9 (20–35 %, slider) · C = (kcal − 4P − 9F) / 4
- Moving average: trailing 7-day mean of weigh-ins.
- Adaptive TDEE = avg logged intake − (weight-trend slope × 7700 kcal/kg) over the last 28 days, using only days with logged food.
  Blended with the formula until ≥ 7 logged days and ≥ 4 weigh-ins exist; full weight at 21 logged days.

## Food data & licences
- **Open Food Facts** (ODbL): attribution shown in Settings; share-alike applies to databases derived from it. Product lookups are cached; search is throttled to < 10/min.
- **NEVO 2025/9.0 (RIVM)**: bundled as `public/nevo.json` (2,328 foods, values unchanged, built by `scripts/build_nevo.py` from the official CSV) and loaded into IndexedDB on first run. Licence: use unchanged, show the reference *"Based on data from NEVO online version 2025/9.0, RIVM, Bilthoven and other data sources"* (shown in Settings), never charge for it.
- **USDA FoodData Central**: put `VITE_USDA_KEY=…` in a git-ignored `.env.local` (see `.env.example`) before building, or paste the key in Settings. Anything in a hosted build's env is visible to its visitors, so only host publicly with a key you're OK sharing.

## Recipe generator
Calls Google Gemini (free tier) or Anthropic Claude straight from the browser with **your own key** (stored only on-device); choose in Profile. Nutrition is an AI estimate, flagged as such. This is the only feature needing internet + a key.

## Hosting free on an iPhone (PWA)
`.github/workflows/pages.yml` builds and deploys to GitHub Pages on every push to `main`
(repo Settings → Pages → Source: *GitHub Actions*). Open the `https://<user>.github.io/<repo>/` link in **Safari**,
Share → **Add to Home Screen**. Home Screen apps are exempt from Safari's 7-day storage cap, and the app also requests
persistent storage. Use Profile → *Save backup* occasionally (JSON incl. restore) as a safety net.
