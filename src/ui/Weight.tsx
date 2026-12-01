import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { daysBetween, movingAverage, today } from '../lib/calc';
import { useTargets } from './hooks';

function Chart({ pts }: { pts: { date: string; kg: number; avg: number }[] }) {
  if (pts.length < 2) return <div className="mute">Log at least two weigh-ins to see the graph.</div>;
  const W = 520, H = 200, P = 28;
  const t0 = pts[0].date, span = Math.max(1, daysBetween(t0, pts[pts.length - 1].date));
  const ys = pts.flatMap((p) => [p.kg, p.avg]); const lo = Math.min(...ys) - 0.5, hi = Math.max(...ys) + 0.5;
  const X = (d: string) => P + (daysBetween(t0, d) / span) * (W - P * 1.5), Y = (v: number) => H - P - ((v - lo) / (hi - lo)) * (H - P * 1.6);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)},${Y(p.avg).toFixed(1)}`).join('');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Body weight with 7-day moving average">
      {[lo, (lo + hi) / 2, hi].map((v) => <g key={v}><line x1={P} x2={W - 8} y1={Y(v)} y2={Y(v)} stroke="#e4ece7" /><text x={2} y={Y(v) + 4} fontSize="11" fill="#76857d">{v.toFixed(1)}</text></g>)}
      {pts.map((p) => <circle key={p.date} cx={X(p.date)} cy={Y(p.kg)} r="3" fill="#b7d9c8" />)}
      <path d={line} fill="none" stroke="#4f9d7a" strokeWidth="2.5" strokeLinejoin="round" />
      <text x={P} y={H - 6} fontSize="11" fill="#76857d">{pts[0].date}</text><text x={W - 8} y={H - 6} fontSize="11" fill="#76857d" textAnchor="end">{pts[pts.length - 1].date}</text>
    </svg>);
}

export function WeightPage() {
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), [], []);
  const t = useTargets();
  const [kg, setKg] = useState('');
  const [date, setDate] = useState(today());
  const pts = movingAverage(weights, 7);
  const a = t?.adaptive;
  const save = async () => { const v = parseFloat(kg.replace(',', '.')); if (v > 20 && v < 400) { await db.weights.put({ date, kg: v }); setKg(''); } };
  return (
    <>
      <h1>Weight</h1>
      <div className="card">
        <form className="row" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} style={{ width: 150 }} />
          <input inputMode="decimal" placeholder="kg" value={kg} onChange={(e) => setKg(e.target.value)} />
          <button className="primary">Save</button>
        </form>
      </div>
      <div className="card"><Chart pts={pts} />
        <div className="mute small">Dots: daily weigh-ins · line: 7-day moving average{a?.slopeKgPerWeek != null ? ` · trend ${a.slopeKgPerWeek > 0 ? '+' : ''}${a.slopeKgPerWeek.toFixed(2)} kg/week (last 28 days)` : ''}</div></div>
      {t && <div className="card">
        <h2 style={{ marginTop: 0 }}>Adaptive TDEE</h2>
        <div className="row" style={{ alignItems: 'baseline' }}><span className="big">{Math.round(a!.tdee)}</span><span className="mute">kcal/day</span></div>
        <div className="mute small" style={{ marginTop: 6 }}>Formula estimate: {Math.round(t.formula)} kcal.{' '}
          {a!.observed == null ? `Needs ≥7 logged days and ≥4 weigh-ins in the last 28 days (you have ${a!.loggedDays} / ${a!.weighIns}); using the formula until then.`
            : `Observed from your data: ${Math.round(a!.observed)} kcal (avg intake ${Math.round(a!.avgIntake!)} − trend × 7700 kcal/kg), trusted ${Math.round(a!.confidence * 100)}% over ${a!.loggedDays} logged days. Days without logged food are ignored, not counted as 0.`}</div>
        {!t.settings.useAdaptive && <div className="mute small">Adaptive is switched off in Settings; targets use the formula.</div>}
      </div>}
      <h2>History</h2>
      <div className="card" style={{ padding: '0 14px' }}>{[...weights].reverse().slice(0, 30).map((w) => (
        <div key={w.date} className="item row"><span className="grow">{w.date}</span><b>{w.kg.toFixed(1)} kg</b><button className="ghost danger" onClick={() => db.weights.delete(w.date)}>✕</button></div>))}</div>
    </>
  );
}
