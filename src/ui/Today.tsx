import { useState } from 'react';
import { db } from '../lib/db';
import { addDays, parseDate, sumNutrients, today } from '../lib/calc';
import { useDayEntries, useTargets } from './hooks';
import type { Entry, Meal } from '../lib/types';

const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const r = Math.round;

function Progress({ label, value, target, unit, color }: { label: string; value: number; target: number; unit: string; color?: string }) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <div style={{ marginBottom: 8 }}>
      <div className="row small"><span>{label}</span><span className="right mute">{r(value)} / {r(target)} {unit}</span></div>
      <div className="bar"><i style={{ width: pct + '%', background: color }} /></div>
    </div>
  );
}

export function TodayPage({ date, setDate, onAdd }: { date: string; setDate: (d: string) => void; onAdd: (m: Meal) => void }) {
  const entries = useDayEntries(date);
  const t = useTargets();
  const [editing, setEditing] = useState<Entry | null>(null);
  const total = sumNutrients(entries.map((e) => e.nutrients));
  const label = date === today() ? 'Today' : parseDate(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return (
    <>
      <div className="row"><button className="ghost" onClick={() => setDate(addDays(date, -1))}>‹</button><h1 className="grow" style={{ textAlign: 'center' }}>{label}</h1>
        <button className="ghost" disabled={date >= today()} onClick={() => setDate(addDays(date, 1))}>›</button></div>
      <div className="card">
        <div className="row" style={{ alignItems: 'baseline' }}>
          <span className="big">{r(total.kcal)}</span><span className="mute">/ {t ? r(t.targets.kcal) : '…'} kcal</span>
          <span className="right"><b>{r(total.protein)} g</b> <span className="mute">protein</span></span>
        </div>
        {t && <div style={{ marginTop: 12 }}>
          <Progress label="Calories" value={total.kcal} target={t.targets.kcal} unit="kcal" />
          <Progress label="Protein" value={total.protein} target={t.targets.protein} unit="g" color="var(--prot)" />
          <Progress label="Fat" value={total.fat} target={t.targets.fat} unit="g" color="var(--fat)" />
          <Progress label="Carbs" value={total.carbs} target={t.targets.carbs} unit="g" color="var(--carb)" />
          {!t.hasWeight && <div className="mute small">Log your weight in the Weight tab for personalised targets.</div>}
        </div>}
      </div>
      {MEALS.map((m) => {
        const list = entries.filter((e) => e.meal === m);
        return (
          <div key={m}>
            <div className="row"><h2 className="grow">{m} · {r(sumNutrients(list.map((e) => e.nutrients)).kcal)} kcal</h2><button className="ghost" onClick={() => onAdd(m)}>+ Add</button></div>
            {list.length > 0 && <div className="card" style={{ padding: '0 14px' }}>
              {list.map((e) => (
                <div key={e.id} className="item row" onClick={() => setEditing(e)}>
                  <div className="grow"><div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</div>
                    <div className="mute small">{+e.qty.toFixed(1)} {e.unit}{e.unit !== 'g' && e.grams ? ` · ${r(e.grams)} g` : ''} · P {r(e.nutrients.protein)} g</div></div>
                  <b>{r(e.nutrients.kcal)}</b>
                </div>))}
            </div>}
          </div>);
      })}
      {editing && <div className="sheet" onClick={() => setEditing(null)}><div onClick={(e) => e.stopPropagation()}>
        <h1>{editing.name}</h1><div className="mute">{r(editing.nutrients.kcal)} kcal · {r(editing.nutrients.protein)} g protein</div>
        <label>Scale amount (×)</label>
        <ScaleEntry entry={editing} done={() => setEditing(null)} />
      </div></div>}
    </>
  );
}

function ScaleEntry({ entry, done }: { entry: Entry; done: () => void }) {
  const [qty, setQty] = useState(String(+entry.qty.toFixed(2)));
  const q = parseFloat(qty) || 0, f = entry.qty ? q / entry.qty : 0;
  const save = async () => {
    const s = (v: number) => v * f;
    await db.entries.update(entry.id!, { qty: q, grams: s(entry.grams), nutrients: { kcal: s(entry.nutrients.kcal), protein: s(entry.nutrients.protein), fat: s(entry.nutrients.fat), carbs: s(entry.nutrients.carbs) } });
    done();
  };
  return <>
    <div className="row"><input type="number" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /><span className="mute">{entry.unit}</span></div>
    <div className="row" style={{ marginTop: 14 }}>
      <button className="danger" onClick={async () => { await db.entries.delete(entry.id!); done(); }}>Delete</button>
      <button className="primary right" disabled={q <= 0} onClick={save}>Save</button></div>
  </>;
}
