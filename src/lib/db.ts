import Dexie, { type Table } from 'dexie';
import type { Entry, Food, Recipe, Settings, WeightEntry } from './types';

export const DEFAULT_SETTINGS: Settings = {
  id: 'main', sex: 'male', age: 30, heightCm: 178, activity: 1.55, goalKcalDelta: 0,
  proteinPerKg: 1.8, fatPct: 0.27, useAdaptive: true, usdaKey: '', anthropicKey: '', recipeModel: 'claude-sonnet-5-5',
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
  return { ...DEFAULT_SETTINGS, ...(await db.settings.get('main')) };
}
export const saveSettings = (s: Settings) => db.settings.put(s);
