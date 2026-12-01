import { useEffect, useState } from 'react';
import { downloadBackup, isPersisted, requestPersistence, restoreBackup } from '../lib/backup';
import { saveSettings } from '../lib/db';
import { exportCsv } from '../lib/csv';
import { NEVO_CREDIT } from '../lib/sources';
import { useSettings, useTargets } from './hooks';
import { ProfileForm } from './ProfileForm';
import type { Meal, Settings } from '../lib/types';

export function SettingsPage() {
  const s = useSettings(); const t = useTargets();
  const [editing, setEditing] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { isPersisted().then(setPersisted); }, []);
  const last = Number(localStorage.getItem('lastBackup') || 0);
  const up = (p: Partial<Settings>) => saveSettings({ ...s, ...p });
  if (editing) return <><h1 style={{ marginTop: 16 }}>Edit profile & goal</h1><ProfileForm key="edit" initial={s} submitLabel="Save" onDone={() => setEditing(false)} /></>;
  const total = Object.values(s.mealSplit).reduce((a, b) => a + b, 0) || 1;
  return (
    <>
      <h1>Profile</h1>
      <div className="card hero">
        <div className="row"><div className="grow"><b>{s.name || 'You'}</b><div className="mute small">{s.sex === 'male' ? 'Male' : 'Female'} · {s.age} y · {s.heightCm} cm · {t ? t.weightKg.toFixed(1) : '…'} kg</div></div>
          <button onClick={() => setEditing(true)}>Edit</button></div>
        {t && <div style={{ marginTop: 10 }}>
          <div className="mute small">Goal: {t.plan.mode === 'maintain' ? 'maintain weight' : `${s.goalWeightKg} kg by ${s.goalDate}`} · TDEE {Math.round(t.tdee)} kcal ({s.useAdaptive && t.adaptive.observed != null ? 'adaptive' : 'formula'})</div>
          <div style={{ marginTop: 4 }}><b>{Math.round(t.targets.kcal)} kcal</b> · P {Math.round(t.targets.protein)} g · F {Math.round(t.targets.fat)} g · C {Math.round(t.targets.carbs)} g</div></div>}
        <label className="row check"><input type="checkbox" checked={s.useAdaptive} onChange={(e) => up({ useAdaptive: e.target.checked })} /> Use adaptive TDEE when there is enough data</label>
      </div>

      <h2>Suggested split per meal</h2>
      <div className="card">
        <div className="grid4">{(['breakfast', 'lunch', 'dinner', 'snack'] as Meal[]).map((m) => (
          <div key={m}><label style={{ textTransform: 'capitalize', marginTop: 0 }}>{m} %</label>
            <input type="number" inputMode="numeric" value={Math.round((s.mealSplit[m] / total) * 100)} onChange={(e) => up({ mealSplit: { ...s.mealSplit, [m]: Math.max(0, parseFloat(e.target.value) || 0) / 100 } })} /></div>))}</div>
        <div className="mute small" style={{ marginTop: 6 }}>Shares are normalised to 100%. Used for the suggested amounts under each meal.</div>
      </div>

      <h2>Food data</h2>
      <div className="card">
        <label style={{ marginTop: 0 }}>USDA FoodData Central API key (backup search)</label>
        <input value={s.usdaKey} placeholder="Free key from fdc.nal.usda.gov" onChange={(e) => up({ usdaKey: e.target.value.trim() })} />
        <div className="mute small" style={{ marginTop: 12 }}>
          Generic Dutch foods: {NEVO_CREDIT}. Barcoded products: <a href="https://openfoodfacts.org">Open Food Facts</a> (ODbL, attribution and share-alike apply). Backup: USDA FoodData Central.</div>
      </div>

      <h2>Recipe generator</h2>
      <div className="card">
        <div className="seg">
          <button className={s.recipeProvider === 'gemini' ? 'on' : ''} onClick={() => up({ recipeProvider: 'gemini' })}>Google Gemini (free tier)</button>
          <button className={s.recipeProvider === 'anthropic' ? 'on' : ''} onClick={() => up({ recipeProvider: 'anthropic' })}>Anthropic Claude</button></div>
        {s.recipeProvider === 'gemini' ? <>
          <label>Gemini API key — free at <a href="https://aistudio.google.com/apikey">aistudio.google.com/apikey</a></label>
          <input type="password" value={s.geminiKey} placeholder="AIza…" onChange={(e) => up({ geminiKey: e.target.value.trim() })} />
          <label>Model</label><input value={s.geminiModel} onChange={(e) => up({ geminiModel: e.target.value.trim() })} />
          <div className="mute small" style={{ marginTop: 6 }}>On Google's free tier, prompts may be used to improve its products. Only your recipe request is sent, never your profile or log. Free limits are per minute and per day.</div>
        </> : <>
          <label>Anthropic API key (paid; needs credit in the Anthropic Console)</label>
          <input type="password" value={s.anthropicKey} placeholder="sk-ant-…" onChange={(e) => up({ anthropicKey: e.target.value.trim() })} />
          <label>Model</label><input value={s.recipeModel} onChange={(e) => up({ recipeModel: e.target.value.trim() })} />
        </>}
        <div className="mute small" style={{ marginTop: 6 }}>Keys are stored only on this device. Requests go straight from your browser to the provider.</div>
      </div>

      <h2>Your data</h2>
      <div className="card">
        <div className="small">Stored on this device. {persisted ? '✅ Protected from automatic clean-up.' : <>⚠️ Not marked as protected. <button className="ghost" onClick={async () => setPersisted(await requestPersistence())}>Protect now</button> On iPhone, add the app to your Home Screen first.</>}</div>
        <div className="mute small" style={{ marginTop: 6 }}>Last backup: {last ? new Date(last).toLocaleDateString() : 'never'}. Save a backup to Files/iCloud now and then. It's your safety net.</div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="primary" onClick={downloadBackup}>Save backup</button>
          <label className="btn" style={{ margin: 0, color: 'var(--ink)', fontSize: '1rem' }}>Restore<input type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f || !confirm('Restoring replaces ALL data on this device. Continue?')) return;
            try { setMsg(await restoreBackup(await f.text())); } catch (er: any) { setMsg(er.message); }
          }} /></label></div>
        {msg && <div className="small" style={{ marginTop: 8 }}>{msg}</div>}
      </div>

      <h2>Export</h2>
      <div className="card row">{(['log', 'weight', 'foods'] as const).map((k) => <button key={k} onClick={() => exportCsv(k)}>{k} CSV</button>)}</div>
    </>
  );
}
