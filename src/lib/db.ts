import Dexie, { type Table } from 'dexie';
import type { Entry, Food, Recipe, Settings, WeightEntry } from './types';

// Optional build-time default (put VITE_USDA_KEY in a git-ignored .env.local). Can always be overridden in Settings.
const ENV_USDA_KEY: string = (import.meta as any).env?.VITE_USDA_KEY ?? '';

export const DEFAULT_SETTINGS: Settings = {
  id: 'main', sex: 'male', age: 30, heightCm: 178, activity: 1.55, name: '', profileDone: false,
  goalWeightKg: 75, goalDate: '', mealSplit: { breakfast: 0.25, lunch: 0.3, dinner: 0.35, snack: 0.1 },
  proteinPerKg: 1.8, fatPct: 0.27, useAdaptive: true, usdaKey: ENV_USDA_KEY, recipeProvider: 'gemini', geminiKey: '', geminiModel: 'gemini-2.5-flash', anthropicKey: '', recipeModel: 'claude-sonnet-5-5',
};

// Four separate stores for foods / log entries / recipes / body weight, as requested.
class AppDB extends Dexie {
  foods!: Table<Food, number>;
  entries!: Table<Entry, number>;
  recipes!: Table<Recipe, number>;
  weights!: Table<WeightEntry, string>;
  settings!: Table<Settings, string>;
  constructor() {
    super('calorie-tracker');
    this.version(1).stores({
      foods: '++id, name, barcode, favourite, lastUsed, [source+sourceId]',
      entries: '++id, date, createdAt, foodId',
      recipes: '++id, name, isSavedMeal',
      weights: 'date',
      settings: 'id',
    });
  }
}
export const db = new AppDB();

export async function getSettings(): Promise<Settings> {
  const st = await db.settings.get('main');
  return { ...DEFAULT_SETTINGS, ...st, usdaKey: st?.usdaKey || ENV_USDA_KEY };
}
export const saveSettings = (s: Settings) => db.settings.put(s);
