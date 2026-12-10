import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { cookedPer100g } from '../lib/calc';
import { searchLocal } from '../lib/sources';
import type { Food } from '../lib/types';

const r = Math.round;
const num = (s: string) => parseFloat(s.replace(',', '.')) || 0;

/**
 * Dry/raw → cooked calculator. Enter how many grams of the dry food you cooked and what the cooked result weighs; this
 * creates a "cooked" food whose per-100 g values keep the same total nutrients. Afterwards you just log how much cooked food you ate.
 */
export function CookedConverter({ onClose, onSaved }: { onClose: () => void; onSaved: (f: Food) => void }) {
  const [q, setQ] = useState('');
  const [dry, setDry] = useState<Food | null>(null);
  const [dryG, setDryG] = useState('100');
  const [cookedG, setCookedG] = useState('');
  const [name, setName] = useState('');
  const results = useLiveQuery(() => searchLocal(q, 15), [q], []);

  const dg = num(dryG), cg = num(cookedG);
  const ok = !!dry && dg > 0 && cg > 0 && name.trim();
  const out = dry && dg > 0 && cg > 0 ? cookedPer100g(dry.per100g, dg, cg) : null;

  const pick = (f: Food) => { setDry(f); setName(`${f.name} (cooked)`); setQ(''); };
  const save = async () => {
    if (!ok || !dry || !out) return;
    const cookedFrom = { foodId: dry.id, name: dry.name, dryGrams: dg, cookedGrams: cg };
    // Re-running the calculator for the same dry food + name updates that cooked food instead of duplicating it.
    const existing = await db.foods.filter((f) => !!f.cookedFrom && f.cookedFrom.foodId === dry.id && f.name === name.trim()).first();
    if (existing?.id) { const upd = { ...existing, per100g: out, cookedFrom }; await db.foods.put(upd); onSaved(upd); return; }
    const food: Food = { name: name.trim(), brand: dry.brand, source: 'manual', per100g: out, servings: [], favourite: 0, useCount: 0, cookedFrom };
    onSaved({ ...food, id: await db.foods.add(food) });
  };

  return (
    <div className="full"><div>
      <div className="row" style={{ paddingTop: 12 }}><button className="ghost" onClick={onClose}>‹ Back</button><h1 style={{ margin: 0 }} className="grow">Dry → cooked</h1></div>
      <div className="mute small" style={{ margin: '6px 0 10px' }}>Cooking changes the weight (water), not the nutrients. Tell me what you cooked and what it weighed; afterwards you only log how much of the cooked food you ate.</div>

      {!dry ? <>
        <label>1. Which dry / raw food?</label>
        <input type="search" autoFocus placeholder="e.g. rice, pasta, oats, chicken…" value={q} onChange={(e) => setQ(e.target.value)} />
        {results.map((f) => (
          <div key={f.id} className="item row" style={{ cursor: 'pointer' }} onClick={() => pick(f)}>
            <div className="grow"><div className="ell">{f.name}{f.brand ? <span className="mute"> · {f.brand}</span> : null}</div>
              <div className="mute small">{r(f.per100g.kcal)} kcal · P {r(f.per100g.protein)} /100 g</div></div>
          </div>))}
      </> : <>
        <div className="card"><div className="row"><div className="grow"><b>{dry.name}</b><div className="mute small">dry/raw: {r(dry.per100g.kcal)} kcal · P {r(dry.per100g.protein)} · F {r(dry.per100g.fat)} · C {r(dry.per100g.carbs)} per 100 g</div></div>
          <button className="ghost" onClick={() => setDry(null)}>Change</button></div></div>

        <div className="grid2">
          <div><label>2. Dry weight you cooked (g)</label><input inputMode="decimal" value={dryG} onChange={(e) => setDryG(e.target.value)} /></div>
          <div><label>3. Cooked weight afterwards (g)</label><input inputMode="decimal" autoFocus placeholder="e.g. 300" value={cookedG} onChange={(e) => setCookedG(e.target.value)} /></div>
        </div>
        <label>Name of the cooked food</label><input value={name} onChange={(e) => setName(e.target.value)} />

        {out && <div className="plan" style={{ marginTop: 14 }}>
          <b>{r(dg)} g dry → {r(cg)} g cooked (×{(cg / dg).toFixed(2)})</b>
          <div className="small">Cooked per 100 g: <b>{r(out.kcal)} kcal</b> · P {out.protein.toFixed(1)} · F {out.fat.toFixed(1)} · C {out.carbs.toFixed(1)}</div>
          <div className="small mute">The whole {r(cg)} g pot = {r((dry.per100g.kcal * dg) / 100)} kcal, same as the {r(dg)} g dry.</div>
        </div>}
        <button className="primary wide" style={{ marginTop: 16 }} disabled={!ok} onClick={save}>Save cooked food</button>
      </>}
    </div></div>
  );
}
