import { db } from './db';
import { ensureNevo } from './sources';
import type { Food } from './types';

/** Ask the browser not to evict our data. Safari 17+ honours this for Home Screen apps. */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false; } catch { return false; }
}
export const isPersisted = async () => { try { return (await navigator.storage?.persisted?.()) ?? false; } catch { return false; } };

// Unmodified NEVO foods are rebuilt from the bundled file, so the backup only keeps ones you touched.
const touched = (f: Food) => f.source !== 'nevo' || f.favourite === 1 || f.useCount > 0 || !!f.lastUsed || f.servings.some((s) => s.label !== 'ml');

export async function downloadBackup() {
  const data = {
    app: 'calorie-tracker', version: 1, exportedAt: new Date().toISOString(),
    foods: (await db.foods.toArray()).filter(touched), entries: await db.entries.toArray(), recipes: await db.recipes.toArray(),
    weights: await db.weights.toArray(), settings: await db.settings.toArray(),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: `calorie-tracker-backup-${new Date().toISOString().slice(0, 10)}.json` }).click();
  URL.revokeObjectURL(url);
  localStorage.setItem('lastBackup', String(Date.now()));
}

/** Replaces ALL local data with the backup file. */
export async function restoreBackup(text: string): Promise<string> {
  const d = JSON.parse(text);
  if (d.app !== 'calorie-tracker' || !Array.isArray(d.entries)) throw new Error('This is not a Calorie Tracker backup file.');
  await db.transaction('rw', [db.foods, db.entries, db.recipes, db.weights, db.settings], async () => {
    await Promise.all([db.foods.clear(), db.entries.clear(), db.recipes.clear(), db.weights.clear(), db.settings.clear()]);
    await db.foods.bulkAdd(d.foods); await db.entries.bulkAdd(d.entries); await db.recipes.bulkAdd(d.recipes);
    await db.weights.bulkAdd(d.weights); await db.settings.bulkAdd(d.settings);
  });
  await ensureNevo();
  return `Restored ${d.entries.length} log entries, ${d.weights.length} weigh-ins, ${d.recipes.length} recipes.`;
}
