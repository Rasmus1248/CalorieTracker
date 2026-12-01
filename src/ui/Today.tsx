import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { addDays, parseDate, sumNutrients, today } from '../lib/calc';
import { useDayEntries, useTargets } from './hooks';
import type { Entry, Meal } from '../lib/types';

const MEALS: { key: Meal; icon: string }[] = [{ key: 'breakfast', icon: '🌅' }, { key: 'lunch', icon: '🥪' }, { key: 'dinner', icon: '🍲' }, { key: 'snack', icon: '🍎' }];
const r = Math.round;

export function Ring({ value, target, size = 132 }: { value: number; target: number; size?: number }) {
  const R = size / 2 - 11, C = 2 * Math.PI * R, pct = target > 0 ? Math.min(1, value / target) : 0, over = target > 0 && value > target * 1.05;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${r(value)} of ${r(target)} kcal`}>
      <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke="var(--accent-soft)" strokeWidth="12" />
      <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke={over ? 'var(--warn)' : 'var(--accent)'} strokeWidth="12" strokeLinecap="round"
        strokeDasharray={`${C * pct} ${C}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray .4s' }} />
      <text x="50%" y="47%" textAnchor="middle" fontSize="26" fontWeight="700" fill="var(--ink)">{over ? '+' + r(value - target) : r(Math.max(0, target - value))}</text>
      <text x="50%" y="62%" textAnchor="middle" fontSize="11" fill="var(--mute)">{over ? 'kcal over' : 'kcal left'}</text>
    </svg>);
}

function Macro({ label, value, target, color }: { label: string; value: number; target: number; color: string }) {
  return (
    <div>
      <div className="row small"><span style={{ fontWeight: 600 }}>{label}</span><span className="right mute">{r(value)} / {r(target)} g</span></div>
      <div className="bar"><i style={{ width: Math.min(100, target ? (value / target) * 100 : 0) + '%', background: color }} /></div>
    </div>);
}

/** Scrollable calendar bar of past days. Dot colour shows how that day went vs. today's target. */
function DateStrip({ date, setDate, target }: { date: string; setDate: (d: string) => void; target?: number }) {
  const days = Array.from({ length: 120 }, (_, i) => addDays(today(), i - 119));
  const totals = useLiveQuery(async () => {
    const m: Record<string, number> = {};
    (await db.entries.where('date').aboveOrEqual(days[0]).toArray()).forEach((e) => (m[e.date] = (m[e.date] ?? 0) + e.nutrients.kcal));
    return m;
  }, [], {} as Record<string, number>);
  const sel = useRef<HTMLButtonElement>(null);
  useEffect(() => { sel.current?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [date]);
  const month = parseDate(date).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return (
    <div>
      <div className="row" style={{ margin: '14px 0 6px' }}>
        <b className="grow">{month}</b>
        <label className="jump">📅 Jump<input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        {date !== today() && <button className="ghost" onClick={() => setDate(today())}>Today</button>}
      </div>
      <div className="strip">
        {days.map((d) => {
          const k = totals[d] ?? 0, ratio = target ? k / target : 0, dt = parseDate(d);
          const cls = !k ? '' : ratio > 1.1 ? 'over' : ratio >= 0.85 ? 'hit' : 'under';
          return (
            <button key={d} ref={d === date ? sel : undefined} className={`day ${d === date ? 'on' : ''}`} onClick={() => setDate(d)} aria-label={d}>
              <span>{dt.toLocaleDateString(undefined, { weekday: 'narrow' })}</span><b>{dt.getDate()}</b><i className={cls} />
            </button>);
        })}
      </div>
    </div>);
}

export function TodayPage({ date, setDate, onAdd }: { date: string; setDate: (d: string) => void; onAdd: (m: Meal) => void }) {
  const entries = useDayEntries(date);
  const t = useTargets();
  const [editing, setEditing] = useState<Entry | null>(null);
  const total = sumNutrients(entries.map((e) => e.nutrients));
  const isToday = date === today();
  const plan = t?.plan;
  return (
    <>
      <div className="row" style={{ paddingTop: 14 }}>
        <div className="grow"><div className="mute small">{isToday ? 'Today' : parseDate(date).toLocaleDateString(undefined, { weekday: 'long' })}</div>
          <h1 style={{ margin: 0 }}>{t?.settings.name ? `Hi ${t.settings.name}` : 'Your day'}</h1></div>
        {plan && <span className={`pill ${plan.mode}`}>{plan.mode === 'cut' ? '🔻 Cutting' : plan.mode === 'bulk' ? '🔺 Bulking' : '⚖️ Maintaining'}</span>}
      </div>
      <DateStrip date={date} setDate={setDate} target={t?.targets.kcal} />

      <div className="card hero">
        <div className="row" style={{ gap: 14 }}>
          <Ring value={total.kcal} target={t?.targets.kcal ?? 0} />
          <div className="grow" style={{ display: 'grid', gap: 10 }}>
            <div><div className="mute small">Eaten</div><div className="big">{r(total.kcal)}<span className="mute unit"> / {t ? r(t.targets.kcal) : '…'} kcal</span></div></div>
            {t && <>
              <Macro label="Protein" value={total.protein} target={t.targets.protein} color="var(--prot)" />
              <Macro label="Fat" value={total.fat} target={t.targets.fat} color="var(--fat)" />
              <Macro label="Carbs" value={total.carbs} target={t.targets.carbs} color="var(--carb)" />
            </>}
          </div>
        </div>
        {t && plan && plan.mode !== 'maintain' && <div className="goalline">
          Goal {t.settings.goalWeightKg} kg · {Math.abs(plan.kgToGo).toFixed(1)} kg to {plan.kgToGo < 0 ? 'lose' : 'gain'} · {plan.daysLeft} days left ·{' '}
          <b>{plan.deltaKcal > 0 ? '+' : ''}{r(plan.deltaKcal)} kcal/day</b>{plan.capped && <span className="warn"> · limited for safety, realistic by {plan.realisticDate}</span>}
        </div>}
        {t && !t.hasWeight && <div className="mute small" style={{ marginTop: 8 }}>Log your weight in the Weight tab for personalised targets.</div>}
      </div>

      {MEALS.map(({ key, icon }) => {
        const list = entries.filter((e) => e.meal === key);
        const got = sumNutrients(list.map((e) => e.nutrients)), sug = t?.meals[key];
        return (
          <div key={key} className="card meal">
            <div className="row">
              <span className="micon">{icon}</span>
              <div className="grow"><b style={{ textTransform: 'capitalize' }}>{key}</b>
                <div className="mute small">{r(got.kcal)}{sug ? ` / ${r(sug.kcal)}` : ''} kcal{sug ? ` · suggested P ${r(sug.protein)} g · F ${r(sug.fat)} g · C ${r(sug.carbs)} g` : ''}</div></div>
              <button className="addbtn" onClick={() => onAdd(key)} aria-label={`Add to ${key}`}>+</button>
            </div>
            {sug && <div className="bar thin"><i style={{ width: Math.min(100, (got.kcal / sug.kcal) * 100) + '%' }} /></div>}
            {list.map((e) => (
              <div key={e.id} className="item row" onClick={() => setEditing(e)}>
                <div className="grow"><div className="ell">{e.name}</div>
                  <div className="mute small">{+e.qty.toFixed(1)} {e.unit}{e.unit !== 'g' && e.grams ? ` · ${r(e.grams)} g` : ''} · P {r(e.nutrients.protein)} · F {r(e.nutrients.fat)} · C {r(e.nutrients.carbs)}</div></div>
                <b>{r(e.nutrients.kcal)}</b>
              </div>))}
          </div>);
      })}
      {editing && <div className="sheet" onClick={() => setEditing(null)}><div onClick={(e) => e.stopPropagation()}>
        <h1>{editing.name}</h1><div className="mute">{r(editing.nutrients.kcal)} kcal · {r(editing.nutrients.protein)} g protein</div>
        <label>Amount ({editing.unit})</label>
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
    <input type="number" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
    <div className="row" style={{ marginTop: 14 }}>
      <button className="danger" onClick={async () => { await db.entries.delete(entry.id!); done(); }}>Delete</button>
      <button className="primary right" disabled={q <= 0} onClick={save}>Save</button></div>
  </>;
}
