import { db } from './db';
import { per100gToTotal, scale } from './calc';
import type { Entry, Food, Meal, Recipe } from './types';

export const UNIT_G = 'g';
export const gramsFor = (food: Food, qty: number, unit: string) =>
  unit === UNIT_G ? qty : qty * (food.servings.find((s) => s.label === unit)?.grams ?? 0);

export const mealForNow = (): Meal => {
  const h = new Date().getHours();
  return h < 10 ? 'breakfast' : h < 14 ? 'lunch' : h < 17 ? 'snack' : h < 21 ? 'dinner' : 'snack';
};

/** Writes the entry with a nutrient SNAPSHOT, and remembers the portion for next time. Returns the entry id (for undo). */
export async function logFood(food: Food, qty: number, unit: string, meal: Meal, date: string): Promise<number> {
  const grams = gramsFor(food, qty, unit);
  const entry: Entry = {
    date, meal, createdAt: Date.now(), foodId: food.id, name: food.brand ? `${food.name} (${food.brand})` : food.name,
    grams, qty, unit, nutrients: per100gToTotal(food.per100g, grams),
  };
  return db.transaction('rw', db.entries, db.foods, async () => {
    const id = await db.entries.add(entry);
    if (food.id) await db.foods.update(food.id, { lastUsed: Date.now(), useCount: (food.useCount ?? 0) + 1, lastPortion: { qty, unit } });
    return id;
  });
}

export const recipePerServing = (r: Recipe) => {
  const t = r.ingredients.reduce((a, i) => ({ kcal: a.kcal + i.nutrients.kcal, protein: a.protein + i.nutrients.protein, fat: a.fat + i.nutrients.fat, carbs: a.carbs + i.nutrients.carbs }), { kcal: 0, protein: 0, fat: 0, carbs: 0 });
  return scale(t, 1 / Math.max(1, r.servings));
};

export async function logRecipe(r: Recipe, servings: number, meal: Meal, date: string): Promise<number> {
  const n = scale(recipePerServing(r), servings);
  return db.entries.add({ date, meal, createdAt: Date.now(), name: r.name, grams: 0, qty: servings, unit: 'serving', nutrients: n });
}
