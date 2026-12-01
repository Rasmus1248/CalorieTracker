import type { Recipe, Settings } from './types';

/**
 * Recipe generator. Calls an LLM straight from the browser with the user's OWN API key (kept only in this device's
 * IndexedDB). Providers: Google Gemini (has a free tier) or Anthropic Claude (paid). Nutrient values are estimates.
 */
const SYSTEM = `You are a nutrition-savvy home chef inside a calorie tracker. The user names a food or idea (e.g. "chicken and rice"). NEVER just explain how to cook that item. Always design ONE complete, healthy meal that tastes genuinely good:
- A main protein, a carb source, plenty of vegetables, AND a sauce / dressing / seasoning that makes it delicious (herbs, spices, acid like lemon or vinegar, something savoury or creamy where it fits). Name the sauce and sides explicitly.
- Whole, mostly unprocessed ingredients, sensible cooking methods (roast, grill, sauté with little oil, steam), realistic for a weeknight (about 15-40 minutes).
- Fit the macro targets given in the request: aim within about 10% of the calorie target and at or above the protein target per serving. Add or scale ingredients (e.g. extra vegetables, a measured amount of oil) to hit the numbers rather than ignoring them.
- If the user asks for a specific cuisine, style or ingredient, honour it. If they give no number of servings, use 1.
Reply with ONLY a JSON object, no prose, no code fences:
{"name":string,"servings":number,"notes":string,"ingredients":[{"name":string,"grams":number,"kcal":number,"protein":number,"fat":number,"carbs":number}],"steps":string[]}
Rules: list EVERY ingredient including oil, sauce components and spices that add calories (grams are raw/as-added weights). kcal/protein/fat/carbs are the TOTALS for that ingredient amount (grams for macros), using common realistic nutrition values; the ingredient totals divided by servings must match the per-serving targets. "notes" is one or two short sentences on why it suits the goal and an easy swap. Steps are short, with times and temperatures.`;

type Macros = { kcal: number; protein: number; fat: number; carbs: number };
export interface GenOpts {
  settings: Settings;
  meal?: string; mealTarget?: Macros;       // the suggested amounts for the meal being planned
  dayTarget?: Macros; dayRemaining?: Macros; // whole-day context
  goal?: 'cut' | 'bulk' | 'maintain';
}

function context(o: GenOpts): string {
  const m = (x: Macros) => `${Math.round(x.kcal)} kcal, ${Math.round(x.protein)} g protein, ${Math.round(x.fat)} g fat, ${Math.round(x.carbs)} g carbs`;
  return [
    o.goal && `Goal: ${o.goal === 'cut' ? 'cutting (fat loss), keep it satiating and high in protein and fibre' : o.goal === 'bulk' ? 'bulking (muscle gain), calorie-dense enough but still nutritious' : 'maintaining weight'}.`,
    o.mealTarget && `Target for this ${o.meal ?? 'meal'}, PER SERVING: ${m(o.mealTarget)}.`,
    o.dayTarget && `Daily targets: ${m(o.dayTarget)}.`,
    o.dayRemaining && `Still available today: ${m(o.dayRemaining)}.`,
  ].filter(Boolean).join('\n');
}

async function callGemini(prompt: string, s: Settings): Promise<string> {
  if (!s.geminiKey) throw new Error('Add your Gemini API key in Profile first (free at aistudio.google.com).');
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.geminiModel)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': s.geminiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 4000, temperature: 0.8 },
    }),
  });
  if (!r.ok) {
    const body = await r.text();
    if (r.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(body)) throw new Error('Gemini free limit reached for now (per-minute or per-day). Wait a bit and try again.');
    if (/API key not valid|API_KEY_INVALID/i.test(body)) throw new Error('Gemini rejected the API key. Check that you copied the whole key in Profile.');
    if (r.status === 404) throw new Error('Unknown Gemini model name. Check the Model field in Profile.');
    throw new Error(`Gemini error ${r.status}: ${body.slice(0, 200)}`);
  }
  const j = await r.json();
  const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
  if (!text) throw new Error(j.promptFeedback?.blockReason ? `Gemini blocked the request (${j.promptFeedback.blockReason}).` : 'Gemini returned an empty reply. Please try again.');
  return text;
}

async function callAnthropic(prompt: string, s: Settings): Promise<string> {
  if (!s.anthropicKey) throw new Error('Add your Anthropic API key in Profile first.');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': s.anthropicKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: s.recipeModel, max_tokens: 4000, system: SYSTEM, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!r.ok) {
    const body = await r.text();
    if (/credit balance/i.test(body)) throw new Error('Your Anthropic API account has no credit. Add a few dollars under Plans & Billing in the Anthropic Console (separate from a Claude chat subscription), or switch to Gemini in Profile.');
    if (r.status === 401) throw new Error('The API key was rejected. Check that you copied the whole key in Profile.');
    if (r.status === 404) throw new Error('Unknown model name. Check the Model field in Profile.');
    throw new Error(`Claude API error ${r.status}: ${body.slice(0, 200)}`);
  }
  return (await r.json()).content?.find((c: any) => c.type === 'text')?.text ?? '';
}

export const hasRecipeKey = (s: Settings) => (s.recipeProvider === 'gemini' ? !!s.geminiKey : !!s.anthropicKey);

export async function generateRecipe(prompt: string, o: GenOpts): Promise<Recipe> {
  const full = `User request: ${prompt}\n${context(o)}`;
  const text = o.settings.recipeProvider === 'gemini' ? await callGemini(full, o.settings) : await callAnthropic(full, o.settings);
  let j: any;
  try { j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); }
  catch { throw new Error('The model replied in an unexpected format. Please try again.'); }
  if (!Array.isArray(j.ingredients) || !j.ingredients.length) throw new Error('The recipe came back without ingredients. Please try again.');
  return {
    name: String(j.name), servings: Math.max(1, Number(j.servings) || 1), steps: (j.steps ?? []).map(String), notes: j.notes ? String(j.notes) : undefined, isSavedMeal: 0, createdAt: Date.now(),
    ingredients: j.ingredients.map((i: any) => ({ name: String(i.name), grams: Number(i.grams) || 0,
      nutrients: { kcal: Number(i.kcal) || 0, protein: Number(i.protein) || 0, fat: Number(i.fat) || 0, carbs: Number(i.carbs) || 0 } })),
  };
}
