import { useState } from 'react';
import { db } from '../lib/db';
import type { Food, Serving } from '../lib/types';

type Per = '100g' | '100ml' | 'portion';
const num = (s: string) => parseFloat(s.replace(',', '.')) || 0;
const fmt = (x: number) => String(Math.round(x * 100) / 100);

/**
 * Create / edit a food in YOUR database. All values are stored per 100 g.
 * `initial` with an id => edit in place. Without an id (e.g. a copy of a NEVO/OFF food) => saved as a new own food.
 * Past log entries keep their own nutrient snapshot, so edits never change history.
 */
export function FoodForm({ initial, note, onCancel, onSaved }: { initial?: Partial<Food>; note?: string; onCancel: () => void; onSaved: (f: Food) => void }) {
  const editing = !!initial?.id;
  const p = initial?.per100g;
  const [v, setV] = useState({
    name: initial?.name ?? '', brand: initial?.brand ?? '', barcode: initial?.barcode ?? '', per: '100g' as Per, portionG: '',
    kcal: p ? fmt(p.kcal) : '', protein: p ? fmt(p.protein) : '', fat: p ? fmt(p.fat) : '', carbs: p ? fmt(p.carbs) : '',
  });
  const [servings, setServings] = useState<{ label: string; grams: string }[]>((initial?.servings ?? []).map((s) => ({ label: s.label, grams: fmt(s.grams) })));
  const [err, setErr] = useState('');
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  const basis = v.per === 'portion' ? num(v.portionG) : 100; // grams the entered numbers refer to
  const k = basis > 0 ? 100 / basis : 0;
  const per100 = { kcal: num(v.kcal) * k, protein: num(v.protein) * k, fat: num(v.fat) * k, carbs: num(v.carbs) * k };
  const macroKcal = 4 * per100.protein + 4 * per100.carbs + 9 * per100.fat;
  const mismatch = per100.kcal > 0 && Math.abs(macroKcal - per100.kcal) > Math.max(25, per100.kcal * 0.2);
  const tooMuch = per100.protein + per100.fat + per100.carbs > 100.5;
  const ok = v.name.trim() && v.kcal !== '' && basis > 0 && !tooMuch && per100.kcal >= 0;

  const save = async () => {
    setErr('');
    const code = v.barcode.trim();
    if (code) {
      const dup = await db.foods.where('barcode').equals(code).first();
      if (dup && dup.id !== initial?.id) { setErr(`Barcode ${code} already belongs to “${dup.name}”.`); return; }
    }
    let sv: Serving[] = servings.filter((s) => s.label.trim() && num(s.grams) > 0).map((s) => ({ label: s.label.trim(), grams: num(s.grams) }));
    if (v.per === '100ml' && !sv.some((s) => s.label === 'ml')) sv = [...sv, { label: 'ml', grams: 1 }]; // 1 ml ≈ 1 g
    if (v.per === 'portion' && !sv.some((s) => Math.abs(s.grams - basis) < 0.01)) sv = [{ label: 'portion', grams: basis }, ...sv];
    const food: Food = {
      ...(editing ? (initial as Food) : { favourite: 0 as const, useCount: 0 }),
      name: v.name.trim(), brand: v.brand.trim() || undefined, barcode: code || undefined, per100g: per100, servings: sv,
      source: 'manual', sourceId: editing ? initial!.sourceId : undefined,
    } as Food;
    if (editing) { await db.foods.put(food); onSaved(food); } else { delete (food as Partial<Food>).id; onSaved({ ...food, id: await db.foods.add(food) }); }
  };

  return (
    <div>
      <h1>{editing ? 'Edit food' : 'New food'}</h1>
      {note && <div className="mute small" style={{ marginBottom: 6 }}>{note}</div>}
      <label>Name</label><input value={v.name} onChange={set('name')} autoFocus={!editing} />
      <div className="grid2">
        <div><label>Brand (optional)</label><input value={v.brand} onChange={set('brand')} /></div>
        <div><label>Barcode (optional)</label><input inputMode="numeric" value={v.barcode} onChange={set('barcode')} /></div>
      </div>
      <label>The numbers below are per</label>
      <select value={v.per} onChange={set('per')}><option value="100g">100 g</option><option value="100ml">100 ml</option><option value="portion">1 portion / serving (I’ll enter its weight)</option></select>
      {v.per === 'portion' && <><label>Weight of that portion (g)</label><input inputMode="decimal" value={v.portionG} onChange={set('portionG')} /></>}
      <div className="grid2">
        <div><label>Calories (kcal)</label><input inputMode="decimal" value={v.kcal} onChange={set('kcal')} /></div>
        <div><label>Protein (g)</label><input inputMode="decimal" value={v.protein} onChange={set('protein')} /></div>
        <div><label>Fat (g)</label><input inputMode="decimal" value={v.fat} onChange={set('fat')} /></div>
        <div><label>Carbs (g)</label><input inputMode="decimal" value={v.carbs} onChange={set('carbs')} /></div>
      </div>
      {basis > 0 && v.kcal !== '' && <div className="mute small" style={{ marginTop: 6 }}>Stored as {Math.round(per100.kcal)} kcal · P {fmt(per100.protein)} · F {fmt(per100.fat)} · C {fmt(per100.carbs)} per 100 g. Macros add up to ≈ {Math.round(macroKcal)} kcal.</div>}
      {mismatch && <div className="warn small" style={{ marginTop: 4 }}>⚠️ The calories don’t match the macros. Double-check the label (fibre, alcohol and rounding can explain small gaps).</div>}
      {tooMuch && <div className="err" style={{ marginTop: 4 }}>Protein + fat + carbs can’t exceed 100 g per 100 g. Check the “per” setting.</div>}

      <label>Portions (optional): slice, piece, cup…</label>
      {servings.map((s, i) => (
        <div key={i} className="row" style={{ marginBottom: 6 }}>
          <input placeholder="name (e.g. slice)" value={s.label} onChange={(e) => setServings(servings.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <input inputMode="decimal" placeholder="grams" style={{ maxWidth: 100 }} value={s.grams} onChange={(e) => setServings(servings.map((x, j) => (j === i ? { ...x, grams: e.target.value } : x)))} />
          <button className="ghost danger" aria-label="remove portion" onClick={() => setServings(servings.filter((_, j) => j !== i))}>✕</button>
        </div>))}
      <button className="ghost" onClick={() => setServings([...servings, { label: '', grams: '' }])}>+ Add portion</button>

      {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
      <div className="row" style={{ marginTop: 16 }}><button onClick={onCancel}>Cancel</button><button className="primary right" disabled={!ok} onClick={save}>{editing ? 'Save changes' : 'Save food'}</button></div>
    </div>
  );
}
