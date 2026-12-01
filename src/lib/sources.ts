import type { Food, Nutrients } from './types';
import { db } from './db';

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const blank = (): Pick<Food, 'favourite' | 'useCount' | 'servings'> => ({ favourite: 0, useCount: 0, servings: [] });

// ---------------- Open Food Facts ----------------
// Data is ODbL: attribute "Open Food Facts" and share-alike any derived database. Rate limits: 100 req/min for
// product reads, 10 req/min for search; we cache every hit locally and send only on explicit user action.
const OFF_FIELDS = 'code,product_name,brands,nutriments,serving_quantity,serving_size';
let lastOffSearch = 0;

function offToFood(p: any): Food | null {
  const nu = p.nutriments ?? {};
  const kcal = nu['energy-kcal_100g'] ?? (nu['energy_100g'] != null ? n(nu['energy_100g']) / 4.184 : undefined);
  if (!p.product_name || kcal === undefined) return null;
  const servings = [];
  if (n(p.serving_quantity) > 0) servings.push({ label: 'serving', grams: n(p.serving_quantity) });
  return {
    ...blank(), name: p.product_name, brand: p.brands?.split(',')[0]?.trim(), barcode: p.code, source: 'off', sourceId: p.code,
    per100g: { kcal: n(kcal), protein: n(nu.proteins_100g), fat: n(nu.fat_100g), carbs: n(nu.carbohydrates_100g) }, servings,
  };
}

export async function lookupBarcode(code: string): Promise<Food | null> {
  const local = await db.foods.where('barcode').equals(code).first();
  if (local) return local;
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
  if (!r.ok) return null;
  const j = await r.json();
  return j.status === 1 ? offToFood(j.product) : null;
}

export async function searchOff(q: string): Promise<Food[]> {
  const wait = 6500 - (Date.now() - lastOffSearch); // ≤ ~9 searches/min, under the 10/min limit
  if (wait > 0) await new Promise((res) => setTimeout(res, wait));
  lastOffSearch = Date.now();
  const r = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=15&fields=${OFF_FIELDS}`);
  if (!r.ok) return [];
  return ((await r.json()).products ?? []).map(offToFood).filter(Boolean) as Food[];
}

// ---------------- USDA FoodData Central (backup, needs API key) ----------------
export async function searchUsda(q: string, apiKey: string): Promise<Food[]> {
  if (!apiKey) return [];
  const r = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(q)}&pageSize=15&dataType=Foundation,SR%20Legacy`);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.foods ?? []).map((f: any): Food => {
    const get = (num: string) => n(f.foodNutrients?.find((x: any) => x.nutrientNumber === num)?.value);
    return { ...blank(), name: f.description, source: 'usda', sourceId: String(f.fdcId),
      per100g: { kcal: get('208'), protein: get('203'), fat: get('204'), carbs: get('205') } };
  });
}

// ---------------- NEVO (RIVM) ----------------
// NEVO is distributed as a file (nevo-online.rivm.nl). Credit "NEVO-online, RIVM" in the app; it is not charged for.
// We import a user-supplied CSV/TSV so no dataset is bundled with (or fabricated by) the app.
function splitLine(line: string, d: string): string[] {
  const out: string[] = []; let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q; else if (ch === d && !q) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out.map((s) => s.trim());
}
const num = (s: string | undefined) => { const x = parseFloat((s ?? '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };

export function parseNevo(text: string): Food[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const delim = [';', '\t', '|', ','].map((d) => [d, lines[0].split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const head = splitLine(lines[0], delim).map((h) => h.toLowerCase());
  const col = (...keys: string[]) => head.findIndex((h) => keys.some((k) => h === k || h.startsWith(k)));
  const iName = col('voedingsmiddelnaam/dutch food name', 'voedingsmiddelnaam', 'food name', 'name', 'naam');
  const iCode = col('nevo-code', 'nevo code', 'code');
  const iKcal = col('enerc(kcal)', 'enercc', 'energy (kcal)', 'kcal');
  const iProt = col('prot', 'protein', 'eiwit');
  const iFat = col('fat', 'vet');
  const iCarb = col('cho', 'carb', 'koolhydr');
  if (iName < 0 || iKcal < 0) throw new Error('Could not find name / kcal columns in this file');
  return lines.slice(1).map((l) => splitLine(l, delim)).filter((r) => r[iName]).map((r): Food => ({
    ...blank(), name: r[iName], source: 'nevo', sourceId: iCode >= 0 ? r[iCode] : undefined,
    per100g: { kcal: num(r[iKcal]), protein: iProt >= 0 ? num(r[iProt]) : 0, fat: iFat >= 0 ? num(r[iFat]) : 0, carbs: iCarb >= 0 ? num(r[iCarb]) : 0 },
  }));
}

export async function importNevo(text: string): Promise<number> {
  const foods = parseNevo(text);
  await db.transaction('rw', db.foods, async () => {
    const old = await db.foods.filter((f) => f.source === 'nevo').primaryKeys();
    await db.foods.bulkDelete(old);
    await db.foods.bulkAdd(foods);
  });
  return foods.length;
}

/**
 * Bundled NEVO 2025/9.0 (RIVM), public/nevo.json built by scripts/build_nevo.py. Values are unchanged, as the licence requires.
 * Loaded into IndexedDB once so it is searchable offline. 100 ml items get an 'ml' portion (1 ml ≈ 1 g).
 */
export const NEVO_CREDIT = 'Based on data from NEVO online version 2025/9.0, RIVM, Bilthoven and other data sources';
export async function ensureNevo(): Promise<void> {
  const have = new Set((await db.foods.filter((f) => f.source === 'nevo').toArray()).map((f) => f.sourceId));
  if (have.size >= 2300) return;
  const r = await fetch(`${import.meta.env.BASE_URL}nevo.json`);
  if (!r.ok) return;
  const rows: [string, string, string, string, number, number, number, number, number][] = await r.json();
  await db.foods.bulkAdd(rows.filter((x) => !have.has(x[0])).map(([code, nl, en, , kcal, protein, fat, carbs, ml]): Food => ({
    ...blank(), name: nl, altName: en, source: 'nevo', sourceId: code, per100g: { kcal, protein, fat, carbs },
    servings: ml ? [{ label: 'ml', grams: 1 }] : [],
  })));
}

/** Save an external food locally (so it is cached, offline-searchable, and has an id for the log). */
export async function saveFood(f: Food): Promise<Food> {
  if (f.id) return f;
  if (f.sourceId) {
    const ex = await db.foods.where('[source+sourceId]').equals([f.source, f.sourceId]).first();
    if (ex) return ex;
  }
  const id = await db.foods.add(f);
  return { ...f, id };
}

/** Local search: prefix/word match, ranked favourites → recently used → shorter names. */
export async function searchLocal(q: string, limit = 30): Promise<Food[]> {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const hits = await db.foods.filter((f) => { const s = `${f.name} ${f.altName ?? ''} ${f.brand ?? ''}`.toLowerCase(); return terms.every((t) => s.includes(t)); }).toArray();
  const rank = (f: Food) => (f.name.toLowerCase().startsWith(terms[0]) ? -1e9 : 0) + (f.favourite ? -1e13 : 0) - (f.lastUsed ?? 0) + f.name.length * 1e6 - f.useCount * 1e7;
  return hits.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

export const emptyNutrients = (): Nutrients => ({ kcal: 0, protein: 0, fat: 0, carbs: 0 });
