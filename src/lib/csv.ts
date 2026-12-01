import { db } from './db';

const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(esc).join(',')).join('\n');
const r1 = (x: number) => Math.round(x * 10) / 10;

export async function exportCsv(kind: 'log' | 'weight' | 'foods') {
  let rows: unknown[][];
  if (kind === 'log') {
    const e = await db.entries.orderBy('date').toArray();
    rows = [['date', 'meal', 'food', 'quantity', 'unit', 'grams', 'kcal', 'protein_g', 'fat_g', 'carbs_g'],
      ...e.map((x) => [x.date, x.meal, x.name, x.qty, x.unit, r1(x.grams), r1(x.nutrients.kcal), r1(x.nutrients.protein), r1(x.nutrients.fat), r1(x.nutrients.carbs)])];
  } else if (kind === 'weight') {
    rows = [['date', 'kg'], ...(await db.weights.orderBy('date').toArray()).map((w) => [w.date, w.kg])];
  } else {
    rows = [['name', 'brand', 'barcode', 'source', 'kcal_per_100g', 'protein_per_100g', 'fat_per_100g', 'carbs_per_100g'],
      ...(await db.foods.toArray()).map((f) => [f.name, f.brand, f.barcode, f.source, f.per100g.kcal, f.per100g.protein, f.per100g.fat, f.per100g.carbs])];
  }
  const url = URL.createObjectURL(new Blob(['﻿' + toCsv(rows)], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `calorie-tracker-${kind}.csv` });
  a.click(); URL.revokeObjectURL(url);
}
