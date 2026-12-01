import { useState } from 'react';
import { saveSettings } from '../lib/db';
import { ACTIVITY } from '../lib/calc';
import { exportCsv } from '../lib/csv';
import { importNevo } from '../lib/sources';
import { useSettings, useTargets } from './hooks';
import type { Settings } from '../lib/types';

export function SettingsPage() {
  const s = useSettings(); const t = useTargets();
  const [msg, setMsg] = useState('');
  const up = (p: Partial<Settings>) => saveSettings({ ...s, ...p });
  const numField = (k: 'age' | 'heightCm' | 'goalKcalDelta') => (e: React.ChangeEvent<HTMLInputElement>) => up({ [k]: parseFloat(e.target.value) || 0 });
  return (
    <>
      <h1>Settings</h1>
      <div className="card">
        <div className="grid2">
          <div><label>Sex</label><select value={s.sex} onChange={(e) => up({ sex: e.target.value as any })}><option value="male">Male (S = +5)</option><option value="female">Female (S = −161)</option></select></div>
          <div><label>Age</label><input type="number" value={s.age} onChange={numField('age')} /></div>
          <div><label>Height (cm)</label><input type="number" value={s.heightCm} onChange={numField('heightCm')} /></div>
          <div><label>Goal (kcal/day ±)</label><input type="number" value={s.goalKcalDelta} onChange={numField('goalKcalDelta')} /></div>
        </div>
        <label>Training frequency (f)</label>
        <select value={s.activity} onChange={(e) => up({ activity: parseFloat(e.target.value) })}>{ACTIVITY.map((a) => <option key={a.f} value={a.f}>{a.label} — {a.f}</option>)}</select>
        <label>Protein: {s.proteinPerKg.toFixed(1)} g per kg body weight</label>
        <input type="range" min="1.6" max="2.2" step="0.1" value={s.proteinPerKg} onChange={(e) => up({ proteinPerKg: parseFloat(e.target.value) })} />
        <label>Fat: {Math.round(s.fatPct * 100)}% of calories</label>
        <input type="range" min="0.2" max="0.35" step="0.01" value={s.fatPct} onChange={(e) => up({ fatPct: parseFloat(e.target.value) })} />
        <label className="row" style={{ marginTop: 14, color: 'var(--ink)', fontSize: '1rem' }}><input type="checkbox" style={{ width: 'auto' }} checked={s.useAdaptive} onChange={(e) => up({ useAdaptive: e.target.checked })} /> Use adaptive TDEE when enough data</label>
      </div>
      {t && <div className="card"><b>Your targets</b>
        <div className="mute small">TDEE {Math.round(t.tdee)} kcal ({s.useAdaptive && t.adaptive.observed != null ? 'adaptive' : 'formula'}) · weight used {t.weightKg.toFixed(1)} kg</div>
        <div style={{ marginTop: 6 }}>{Math.round(t.targets.kcal)} kcal · P {Math.round(t.targets.protein)} g · F {Math.round(t.targets.fat)} g · C {Math.round(t.targets.carbs)} g</div></div>}

      <h2>Food data</h2>
      <div className="card">
        <label style={{ marginTop: 0 }}>USDA FoodData Central API key (backup search)</label>
        <input value={s.usdaKey} placeholder="Free key from fdc.nal.usda.gov" onChange={(e) => up({ usdaKey: e.target.value.trim() })} />
        <label>Import NEVO (RIVM) file — CSV/TSV from nevo-online.rivm.nl</label>
        <input type="file" accept=".csv,.tsv,.txt" onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          try { setMsg(`Imported ${await importNevo(await f.text())} NEVO foods.`); } catch (er: any) { setMsg(er.message); }
        }} />
        {msg && <div className="small" style={{ marginTop: 6 }}>{msg}</div>}
        <div className="mute small" style={{ marginTop: 10 }}>Sources: barcoded products from <a href="https://openfoodfacts.org">Open Food Facts</a> (ODbL — attribution and share-alike apply; data you export from it stays under ODbL). Generic Dutch foods from <b>NEVO-online, RIVM</b>. Backup: USDA FoodData Central.</div>
      </div>

      <h2>Recipe generator</h2>
      <div className="card">
        <label style={{ marginTop: 0 }}>Anthropic API key</label>
        <input type="password" value={s.anthropicKey} placeholder="sk-ant-…" onChange={(e) => up({ anthropicKey: e.target.value.trim() })} />
        <label>Model</label><input value={s.recipeModel} onChange={(e) => up({ recipeModel: e.target.value.trim() })} />
        <div className="mute small" style={{ marginTop: 6 }}>Stored only on this device. Requests go straight from your browser to Anthropic; nothing else is sent.</div>
      </div>

      <h2>Export</h2>
      <div className="card row">{(['log', 'weight', 'foods'] as const).map((k) => <button key={k} onClick={() => exportCsv(k)}>{k} CSV</button>)}</div>
    </>
  );
}
