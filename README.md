# Calorie Tracker

A free, local-first, offline calorie tracker (installable PWA). No accounts, no server, no paywalls.

```bash
npm install
npm run dev      # develop
npm test         # calculation tests
npm run build    # production build (service worker included) -> dist/
```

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
- **NEVO (RIVM)**: import the file you download from nevo-online.rivm.nl in Settings → *Import NEVO*. Nothing is bundled; the column mapper expects name + kcal (+ protein/fat/carbs) per 100 g. Credit is shown in the app.
- **USDA FoodData Central**: paste your free API key in Settings.

## Recipe generator
Uses the Claude API straight from the browser with **your own key** (stored only on-device). Nutrition is an AI estimate, flagged as such. This is the only feature needing internet + a key.
