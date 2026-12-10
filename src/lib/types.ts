export type Nutrients = { kcal: number; protein: number; fat: number; carbs: number };
export type Source = 'off' | 'nevo' | 'usda' | 'manual' | 'recipe';

/** A named portion, e.g. 1 slice = 35 g. */
export type Serving = { label: string; grams: number };

export interface Food {
  id?: number;
  name: string;
  altName?: string;        // second language name (NEVO English name) for search
  brand?: string;
  barcode?: string;
  source: Source;
  sourceId?: string;
  per100g: Nutrients;      // always stored per 100 g
  servings: Serving[];     // slices, pieces, ...
  favourite: 0 | 1;
  lastUsed?: number;       // epoch ms, for "recent"
  useCount: number;
  lastPortion?: { qty: number; unit: string };
  /** Set when this food was derived from a dry/raw food: dryGrams of it became cookedGrams after cooking. */
  cookedFrom?: { foodId?: number; name: string; dryGrams: number; cookedGrams: number }; // prefill for one-tap logging
}

/** Log entries hold a SNAPSHOT of nutrients, so editing a food never rewrites history. */
export interface Entry {
  id?: number;
  date: string;            // YYYY-MM-DD (local)
  meal: Meal;
  createdAt: number;
  foodId?: number;
  name: string;
  grams: number;
  qty: number;
  unit: string;            // 'g' | serving label
  nutrients: Nutrients;    // totals for this entry
}
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface RecipeIngredient { name: string; grams: number; foodId?: number; per100g?: Nutrients; nutrients: Nutrients }
export interface Recipe {
  id?: number;
  name: string;
  servings: number;
  ingredients: RecipeIngredient[];
  steps: string[];
  lastGrams?: number;      // last logged amount of the finished dish, for one-tap re-logging
  cookedGrams?: number;    // weight of the finished dish (water loss), defaults to the raw ingredient total
  notes?: string;          // short chef's note: why it fits the goals, swaps
  isSavedMeal: 0 | 1;      // saved meal = quick bundle w/o steps
  createdAt: number;
}

export interface WeightEntry { date: string; kg: number }  // key: date

export type Sex = 'male' | 'female';
export interface Settings {
  id: 'main';
  sex: Sex; age: number; heightCm: number;
  activity: number;        // multiplier f
  name: string;
  profileDone: boolean;
  goalWeightKg: number;    // equals current weight => maintain
  goalDate: string;        // YYYY-MM-DD, when you want to reach goalWeightKg
  mealSplit: Record<Meal, number>; // share of daily targets per meal (normalised on use)
  proteinPerKg: number;    // 1.6 - 2.2
  fatPct: number;          // 0.20 - 0.35 of kcal
  useAdaptive: boolean;
  usdaKey: string;
  recipeProvider: 'gemini' | 'anthropic';
  geminiKey: string;
  geminiModel: string;
  anthropicKey: string;
  recipeModel: string;   // Anthropic model
}
