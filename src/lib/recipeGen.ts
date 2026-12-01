import type { Recipe } from './types';

/**
 * Recipe generator. There is no free offline LLM, so this calls the Claude API directly from the browser with the
 * user's OWN API key (stored only in this device's IndexedDB). Nutrient values are the model's estimates.
 */
export async function generateRecipe(prompt: string, opts: { apiKey: string; model: string; kcalPerServing?: number; proteinPerServing?: number }): Promise<Recipe> {
  if (!opts.apiKey) throw new Error('Add your Anthropic API key in Settings first.');
  const sys = `You are a recipe generator for a calorie tracker. Reply with ONLY a JSON object, no prose, no code fences:
{"name":string,"servings":number,"ingredients":[{"name":string,"grams":number,"kcal":number,"protein":number,"fat":number,"carbs":number}],"steps":string[]}
Rules: ingredient grams are raw weights; kcal/protein/fat/carbs are the TOTALS for that ingredient amount (protein/fat/carbs in grams). Use common, realistic nutrition values. Steps are short.`;
  const goal = [opts.kcalPerServing && `about ${Math.round(opts.kcalPerServing)} kcal per serving`, opts.proteinPerServing && `at least ${Math.round(opts.proteinPerServing)} g protein per serving`].filter(Boolean).join(' and ');
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': opts.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: opts.model, max_tokens: 4000, system: sys, messages: [{ role: 'user', content: `${prompt}${goal ? `\nTarget: ${goal}.` : ''}` }] }),
  });
  if (!r.ok) {
    const body = await r.text();
    if (/credit balance/i.test(body)) throw new Error('Your Anthropic API account has no credit. Add a few dollars under Plans & Billing in the Anthropic Console (this is separate from a Claude chat subscription).');
    if (r.status === 401) throw new Error('The API key was rejected. Check that you copied the whole key in Profile.');
    if (r.status === 404) throw new Error('Unknown model name. Check the Model field in Profile.');
    throw new Error(`Claude API error ${r.status}: ${body.slice(0, 200)}`);
  }
  const text: string = (await r.json()).content?.find((c: any) => c.type === 'text')?.text ?? '';
  let j: any;
  try { j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); }
  catch { throw new Error('The model replied in an unexpected format. Please try again.'); }
  if (!Array.isArray(j.ingredients) || !j.ingredients.length) throw new Error('The recipe came back without ingredients. Please try again.');
  return {
    name: String(j.name), servings: Math.max(1, Number(j.servings) || 1), steps: (j.steps ?? []).map(String), isSavedMeal: 0, createdAt: Date.now(),
    ingredients: (j.ingredients ?? []).map((i: any) => ({ name: String(i.name), grams: Number(i.grams) || 0,
      nutrients: { kcal: Number(i.kcal) || 0, protein: Number(i.protein) || 0, fat: Number(i.fat) || 0, carbs: Number(i.carbs) || 0 } })),
  };
}
