import { useState } from 'react';
import { per100gToTotal } from '../lib/calc';
import { recipeDishGrams, recipePer100g, recipeTotal } from '../lib/log';
import type { Recipe } from '../lib/types';

const r = Math.round;

/** Choose how many grams of the finished dish you ate; nutrients come from the dish's average per 100 g. */
export function RecipePortion({ recipe, targetKcal, onLog, onClose }: { recipe: Recipe; targetKcal?: number; onLog: (grams: number) => void; onClose: () => void }) {
  const dish = recipeDishGrams(recipe), per100 = recipePer100g(recipe), total = recipeTotal(recipe);
  const serving = dish / Math.max(1, recipe.servings);
  const [v, setV] = useState(String(r(recipe.lastGrams ?? serving)));
  const grams = parseFloat(v.replace(',', '.')) || 0;
  if (!per100) return <div className="sheet" onClick={onClose}><div onClick={(e) => e.stopPropagation()}><b>{recipe.name}</b><div className="mute">This recipe has no ingredient weights, so it can't be portioned by grams.</div></div></div>;
  const n = per100gToTotal(per100, grams);
  const exact = targetKcal && total.kcal > 0 ? (dish * targetKcal) / total.kcal : 0;
  const chips: [string, number][] = [[`1 serving · ${r(serving)} g`, serving], [`½ · ${r(serving / 2)} g`, serving / 2], [`2 · ${r(serving * 2)} g`, serving * 2]];
  if (exact > 0) chips.push([`meal target · ${r(exact)} g`, exact]);
  return (
    <div className="sheet" onClick={onClose}><div onClick={(e) => e.stopPropagation()}>
      <h1 style={{ margin: '0 0 2px' }}>{recipe.name}</h1>
      <div className="mute small">Whole dish {r(dish)} g · {r(total.kcal)} kcal · average per 100 g: <b>{r(per100.kcal)} kcal</b> · P {per100.protein.toFixed(1)} · F {per100.fat.toFixed(1)} · C {per100.carbs.toFixed(1)}</div>
      <form onSubmit={(e) => { e.preventDefault(); if (grams > 0) onLog(grams); }}>
        <div className="row" style={{ marginTop: 12 }}>
          <input type="text" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} autoFocus onFocus={(e) => e.target.select()} aria-label="grams of the finished dish" />
          <span className="mute">g</span>
        </div>
        <div style={{ marginTop: 8 }}>{chips.map(([l, g]) => <span key={l} className="chip" onClick={() => setV(String(r(g)))}>{l}</span>)}</div>
        <div className="card" style={{ background: 'var(--accent-soft)', border: 'none', marginTop: 4 }}>
          <div className="big">{r(n.kcal)} <span className="mute" style={{ fontSize: '1rem', fontWeight: 400 }}>kcal · {r(grams)} g</span></div>
          <div className="small mute" style={{ marginTop: 4 }}>Protein {r(n.protein)} g · Fat {r(n.fat)} g · Carbs {r(n.carbs)} g</div>
        </div>
        {grams > dish * 1.001 && <div className="warn small">That's more than the whole dish ({r(dish)} g).</div>}
        <div className="row"><button type="button" onClick={onClose}>Cancel</button><button className="primary right" style={{ minWidth: 130 }} disabled={grams <= 0}>Add</button></div>
      </form>
    </div></div>
  );
}
