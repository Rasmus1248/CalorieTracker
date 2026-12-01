import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, saveSettings } from '../lib/db';
import { ACTIVITY, addDays, formulaTdee, goalPlan, today } from '../lib/calc';
import type { Settings } from '../lib/types';

const WEEKS = [4, 8, 12, 16, 24];

/** Used for first-run onboarding and for editing the profile later. */
export function ProfileForm({ initial, onDone, submitLabel, intro }: { initial: Settings; onDone: () => void; submitLabel: string; intro?: boolean }) {
  const latest = useLiveQuery(() => db.weights.orderBy('date').last(), []);
  const [v, setV] = useState({ ...initial });
  const [w, setW] = useState<string>('');
  const [goal, setGoal] = useState<string>('');
  const [weeks, setWeeks] = useState<number>(() => (initial.goalDate ? Math.max(1, Math.round((new Date(initial.goalDate).getTime() - Date.now()) / 6048e5)) : 12));
  const weightKg = parseFloat(w.replace(',', '.')) || latest?.kg || 0;
  const goalKg = parseFloat(goal.replace(',', '.')) || (weightKg || 0);
  const set = (p: Partial<Settings>) => setV({ ...v, ...p });
  const goalDate = addDays(today(), weeks * 7);
  const valid = v.activity >= 1.2 && v.activity <= 2.4 && weightKg > 25 && weightKg < 400 && v.heightCm > 100 && v.age >= 14 && goalKg > 25;
  const tdee = valid ? formulaTdee(v, weightKg) : 0;
  const plan = valid ? goalPlan({ currentKg: weightKg, goalKg, goalDate, today: today(), tdee, sex: v.sex }) : null;

  const save = async () => {
    if (!valid) return;
    if (!latest || Math.abs(latest.kg - weightKg) > 0.001) await db.weights.put({ date: today(), kg: weightKg });
    await saveSettings({ ...v, goalWeightKg: goalKg, goalDate: plan?.mode === 'maintain' ? '' : goalDate, profileDone: true });
    onDone();
  };
  const num = (k: 'age' | 'heightCm') => (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: parseFloat(e.target.value) || 0 });
  const wPlaceholder = latest ? String(latest.kg) : 'kg';
  const gPlaceholder = weightKg ? String(weightKg) : 'kg';

  return (
    <div>
      {intro && <div className="hero-intro"><div className="logo">🥗</div><h1>Welcome</h1><p className="mute">Tell me about you once. I'll turn it into daily calorie and macro targets, and keep them up to date as your weight changes.</p></div>}
      <div className="card">
        <h3>About you</h3>
        <label>Name (optional)</label><input value={v.name} onChange={(e) => set({ name: e.target.value })} />
        <div className="seg" style={{ marginTop: 12 }}>
          <button className={v.sex === 'male' ? 'on' : ''} onClick={() => set({ sex: 'male' })}>Male</button>
          <button className={v.sex === 'female' ? 'on' : ''} onClick={() => set({ sex: 'female' })}>Female</button></div>
        <div className="grid3">
          <div><label>Age</label><input type="number" inputMode="numeric" value={v.age || ''} onChange={num('age')} /></div>
          <div><label>Height (cm)</label><input type="number" inputMode="numeric" value={v.heightCm || ''} onChange={num('heightCm')} /></div>
          <div><label>Weight (kg)</label><input inputMode="decimal" placeholder={wPlaceholder} value={w} onChange={(e) => setW(e.target.value)} /></div>
        </div>
        <label>Training frequency</label>
        <select value={ACTIVITY.some((a) => a.f === v.activity) ? v.activity : 'custom'} onChange={(e) => e.target.value !== 'custom' && set({ activity: parseFloat(e.target.value) })}>
          {ACTIVITY.map((a) => <option key={a.f} value={a.f}>{a.label.split(' (')[0]} · {a.label.match(/\((.*)\)/)?.[1]}</option>)}
          <option value="custom">Custom</option>
        </select>
        <label>Activity coefficient (f) — adjust to fit your real results</label>
        <div className="row"><input type="number" inputMode="decimal" step="0.025" min="1.2" max="2.4" value={v.activity}
          onChange={(e) => set({ activity: parseFloat(e.target.value) || 0 })} />
          <span className="mute small" style={{ whiteSpace: 'nowrap' }}>TDEE = BMR × f</span></div>
        {(v.activity < 1.2 || v.activity > 2.4) && <div className="err">Use a value between 1.2 and 2.4.</div>}
      </div>

      <div className="card">
        <h3>Your goal</h3>
        <div className="grid2">
          <div><label>Goal weight (kg)</label><input inputMode="decimal" placeholder={gPlaceholder} value={goal} onChange={(e) => setGoal(e.target.value)} /></div>
          <div><label>Timeframe</label><select value={weeks} onChange={(e) => setWeeks(+e.target.value)}>{WEEKS.map((x) => <option key={x} value={x}>{x} weeks</option>)}</select></div>
        </div>
        <div className="mute small" style={{ marginTop: 6 }}>Leave the goal weight at your current weight to maintain.</div>
        {plan && <div className={`plan ${plan.mode}`}>
          <b>{plan.mode === 'cut' ? '🔻 Cutting' : plan.mode === 'bulk' ? '🔺 Bulking' : '⚖️ Maintaining'}</b>
          {plan.mode !== 'maintain' ? <div className="small">{Math.abs(plan.kgToGo).toFixed(1)} kg {plan.mode === 'cut' ? 'to lose' : 'to gain'} by {goalDate} · {Math.abs(plan.weeklyKg).toFixed(2)} kg/week ·{' '}
            <b>{plan.deltaKcal > 0 ? '+' : ''}{Math.round(plan.deltaKcal)} kcal/day</b> → about {Math.round(tdee + plan.deltaKcal)} kcal/day.
            {plan.capped && <span className="warn"> That date is too fast to be safe — pace is limited. Realistic date: {plan.realisticDate}.</span>}</div>
            : <div className="small">About {Math.round(tdee)} kcal/day.</div>}
        </div>}
      </div>

      <div className="card">
        <h3>Macros</h3>
        <label>Protein: {v.proteinPerKg.toFixed(1)} g per kg body weight</label>
        <input type="range" min="1.6" max="2.2" step="0.1" value={v.proteinPerKg} onChange={(e) => set({ proteinPerKg: parseFloat(e.target.value) })} />
        <label>Fat: {Math.round(v.fatPct * 100)}% of calories</label>
        <input type="range" min="0.2" max="0.35" step="0.01" value={v.fatPct} onChange={(e) => set({ fatPct: parseFloat(e.target.value) })} />
        <div className="mute small" style={{ marginTop: 6 }}>Carbs fill the rest of your calories.</div>
      </div>
      <button className="primary wide" disabled={!valid} onClick={save}>{submitLabel}</button>
    </div>
  );
}
