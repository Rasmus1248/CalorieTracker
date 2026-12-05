import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { per100gToTotal, suggestPortion, sumNutrients } from '../lib/calc';
import { gramsFor, mealForNow } from '../lib/log';
import { lookupBarcode, saveFood, searchLocal, searchOff, searchUsda } from '../lib/sources';
import { Scanner } from './Scanner';
import { FoodForm } from './FoodForm';
import { useSettings, useTargets } from './hooks';
import type { Food, Meal, Nutrients, Recipe } from '../lib/types';

const r = Math.round;
const num = (s: string) => parseFloat(s.replace(',', '.')) || 0;
type Item = { key: number; name: string; foodId?: number; grams: string; per100g: Nutrients };
let keySeq = 1;

const defaultGrams = (f: Food) => (f.lastPortion ? gramsFor(f, f.lastPortion.qty, f.lastPortion.unit) : f.servings[0]?.grams ?? 100);

/** Build a recipe from your own ingredients: sums nutrition, suggests a portion size for the chosen meal, saves it. */
export function RecipeBuilder({ initial, onClose }: { initial?: Recipe; onClose: (saved: boolean) => void }) {
  const settings = useSettings(); const t = useTargets();
  const [name, setName] = useState(initial?.name ?? '');
  const [items, setItems] = useState<Item[]>(() => (initial?.ingredients ?? []).map((i) => ({
    key: keySeq++, name: i.name, foodId: i.foodId, grams: String(Math.round(i.grams * 10) / 10),
    per100g: i.per100g ?? (i.grams > 0 ? { kcal: (i.nutrients.kcal / i.grams) * 100, protein: (i.nutrients.protein / i.grams) * 100, fat: (i.nutrients.fat / i.grams) * 100, carbs: (i.nutrients.carbs / i.grams) * 100 } : { kcal: 0, protein: 0, fat: 0, carbs: 0 }),
  })));
  const [meal, setMeal] = useState<Meal>(mealForNow());
  const [cooked, setCooked] = useState(initial?.cookedGrams ? String(initial.cookedGrams) : '');
  const [servingsInput, setServingsInput] = useState<string | null>(initial ? String(initial.servings) : null); // null = follow suggestion
  const [q, setQ] = useState('');
  const [online, setOnline] = useState<Food[]>([]);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const [createInit, setCreateInit] = useState<Partial<Food> | null>(null); // non-null => food form is open
  const [scanning, setScanning] = useState(false);
  const lastRow = useRef<HTMLInputElement>(null);

  const favs = useLiveQuery(() => db.foods.where('favourite').equals(1).toArray(), [], []);
  const recents = useLiveQuery(() => db.foods.orderBy('lastUsed').reverse().filter((f) => !!f.lastUsed).limit(12).toArray(), [], []);
  const local = useLiveQuery(() => searchLocal(q, 20), [q], []);

  const rows = items.map((i) => ({ ...i, g: num(i.grams), n: per100gToTotal(i.per100g, num(i.grams)) }));
  const total = sumNutrients(rows.map((x) => x.n));
  const rawGrams = rows.reduce((a, x) => a + x.g, 0);
  const dishGrams = num(cooked) > 0 ? num(cooked) : rawGrams;
  const target = t?.meals[meal];
  const sug = suggestPortion(total, target ?? { kcal: 0, protein: 0, fat: 0, carbs: 0 }, dishGrams);
  const servings = Math.max(1, Math.round(servingsInput !== null ? num(servingsInput) : sug.servings) || 1);
  const per = { kcal: total.kcal / servings, protein: total.protein / servings, fat: total.fat / servings, carbs: total.carbs / servings };
  const canSave = name.trim() && rows.length > 0 && rows.every((x) => x.g > 0);

  const add = async (f: Food) => {
    const saved = f.id ? f : await saveFood(f);
    setItems((a) => [...a, { key: keySeq++, name: saved.brand ? `${saved.name} (${saved.brand})` : saved.name, foodId: saved.id, grams: String(Math.round(defaultGrams(saved) * 10) / 10), per100g: saved.per100g }]);
    setQ(''); setOnline([]); setMsg('');
    setTimeout(() => lastRow.current?.select(), 50);
  };
  const searchOnline = async () => {
    setBusy(true); setMsg('');
    try { let res = await searchOff(q); if (settings?.usdaKey) res = res.concat(await searchUsda(q, settings.usdaKey)); setOnline(res); if (!res.length) setMsg('Nothing found online.'); }
    catch { setMsg('Offline or search failed.'); }
    setBusy(false);
  };
  const save = async () => {
    const rc: Recipe = {
      ...(initial ?? { isSavedMeal: 0 as const, steps: [], createdAt: Date.now() }),
      name: name.trim(), servings, cookedGrams: num(cooked) > 0 ? num(cooked) : undefined,
      ingredients: rows.map((x) => ({ name: x.name, grams: x.g, foodId: x.foodId, per100g: x.per100g, nutrients: x.n })),
    };
    if (initial?.id) await db.recipes.put(rc); else { delete (rc as Partial<Recipe>).id; await db.recipes.add(rc); }
    onClose(true);
  };

  const onBarcode = async (code: string) => {
    setScanning(false); setBusy(true); setMsg('');
    try { const f = await lookupBarcode(code); if (f) await add(f); else { setMsg(`No match for ${code}. Add it once and it's remembered.`); setCreateInit({ barcode: code }); } }
    catch { setMsg('Lookup failed (offline?). Add it manually.'); setCreateInit({ barcode: code }); }
    setBusy(false);
  };

  if (scanning) return <div className="full"><div><div className="row" style={{ paddingTop: 12 }}><h1 style={{ margin: 0 }}>Scan an ingredient</h1></div><Scanner onCode={onBarcode} onCancel={() => setScanning(false)} /></div></div>;
  if (createInit) return <div className="full"><div><FoodForm initial={createInit} note={msg} onCancel={() => setCreateInit(null)} onSaved={async (f) => { setCreateInit(null); await add(f); }} /></div></div>;

  const FoodRow = ({ f }: { f: Food }) => (
    <div className="item row" onClick={() => add(f)} style={{ cursor: 'pointer' }}>
      <div className="grow"><div className="ell">{f.name}{f.brand ? <span className="mute"> · {f.brand}</span> : null}</div>
        <div className="mute small">{r(f.per100g.kcal)} kcal · P {r(f.per100g.protein)} /100 g</div></div><span className="ghost" style={{ color: 'var(--accent)' }}>+</span>
    </div>);

  return (
    <div className="full"><div>
      <div className="row" style={{ paddingTop: 12 }}><button className="ghost" onClick={() => onClose(false)}>‹ Back</button><h1 style={{ margin: 0 }} className="grow">{initial?.id ? 'Edit recipe' : 'Build a recipe'}</h1></div>
      <label>Recipe name</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chicken curry with rice" />

      <h2>Ingredients</h2>
      {rows.length > 0 && <div className="card" style={{ padding: '4px 16px' }}>
        {rows.map((x, i) => (
          <div key={x.key} className="item row">
            <div className="grow"><div className="ell">{x.name}</div><div className="mute small">{r(x.n.kcal)} kcal · P {r(x.n.protein)} · F {r(x.n.fat)} · C {r(x.n.carbs)}</div></div>
            <input inputMode="decimal" aria-label={`grams of ${x.name}`} ref={i === rows.length - 1 ? lastRow : undefined} value={x.grams} style={{ width: 80, textAlign: 'right' }}
              onChange={(e) => setItems(items.map((y) => (y.key === x.key ? { ...y, grams: e.target.value } : y)))} /><span className="mute small">g</span>
            <button className="ghost danger" aria-label={`remove ${x.name}`} onClick={() => setItems(items.filter((y) => y.key !== x.key))}>✕</button>
          </div>))}
      </div>}

      <div className="row">
        <input type="search" placeholder="Search a food to add…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={!initial} />
        <button onClick={() => setScanning(true)} aria-label="Scan barcode">📷</button>
      </div>
      {!q.trim() && (busy || msg) && <div className="mute" style={{ marginTop: 6 }}>{busy ? 'Looking up…' : msg}</div>}
      {q.trim() ? <>
        {local.map((f) => <FoodRow key={f.id} f={f} />)}
        {online.length > 0 && <h2>Online</h2>}{online.map((f, i) => <FoodRow key={i} f={f} />)}
        {busy && <div className="mute">Searching…</div>}{msg && <div className="mute">{msg}</div>}
        {q.trim().length >= 2 && !busy && !online.length && <button style={{ width: '100%', marginTop: 8 }} onClick={searchOnline}>🌐 Search online</button>}
        <button className="ghost" onClick={() => setCreateInit({ name: q })}>+ Add “{q}” to my foods</button>
      </> : <>
        {favs.length > 0 && <div style={{ marginTop: 10 }}>{favs.map((f) => <span key={f.id} className="chip" onClick={() => add(f)}>{f.name}</span>)}</div>}
        {recents.length > 0 && <><h2>Recent</h2>{recents.map((f) => <FoodRow key={f.id} f={f} />)}</>}
        <button className="ghost" onClick={() => setCreateInit({ name: q })}>+ New food</button>
      </>}

      {rows.length > 0 && <>
        <h2>Whole recipe</h2>
        <div className="card hero">
          <div className="row" style={{ alignItems: 'baseline' }}><span className="big">{r(total.kcal)}</span><span className="mute">kcal</span><span className="right small"><b>P {r(total.protein)}</b> · F {r(total.fat)} · C {r(total.carbs)} g</span></div>
          <div className="mute small" style={{ marginTop: 4 }}>{r(rawGrams)} g of raw ingredients</div>
          <label>Weight of the finished dish (g, optional: weigh it after cooking)</label>
          <input inputMode="decimal" placeholder={String(r(rawGrams))} value={cooked} onChange={(e) => setCooked(e.target.value)} />
        </div>

        <h2>Portion size</h2>
        <div className="card">
          <div className="row"><span className="small mute">Portion for</span>
            <select value={meal} onChange={(e) => setMeal(e.target.value as Meal)} style={{ width: 'auto' }}>{(['breakfast', 'lunch', 'dinner', 'snack'] as Meal[]).map((m) => <option key={m}>{m}</option>)}</select>
            {target && <span className="mute small">target {r(target.kcal)} kcal · P {r(target.protein)} g</span>}</div>
          <div className="plan" style={{ marginTop: 12 }}>
            <b>💡 Suggested: {sug.servings} serving{sug.servings > 1 ? 's' : ''} of {r(sug.gramsPerServing)} g</b>
            <div className="small">≈ {r(sug.perServing.kcal)} kcal · P {r(sug.perServing.protein)} · F {r(sug.perServing.fat)} · C {r(sug.perServing.carbs)} each.
              {target && sug.exactGrams < dishGrams - 1 && <> For exactly {r(target.kcal)} kcal, eat {r(sug.exactGrams)} g.</>}
              {target && total.kcal < target.kcal * 0.8 && <span className="warn"> The whole dish is smaller than a typical {meal}: add more ingredients or have it as a side.</span>}</div>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <span className="small">Split into</span>
            <input inputMode="numeric" style={{ width: 70, textAlign: 'center' }} value={servingsInput ?? String(sug.servings)} onChange={(e) => setServingsInput(e.target.value)} />
            <span className="small">servings</span>
            {servingsInput !== null && <button className="ghost" onClick={() => setServingsInput(null)}>Use suggestion</button>}
          </div>
          <div className="small" style={{ marginTop: 8 }}>Per serving ({r(dishGrams / servings)} g): <b>{r(per.kcal)} kcal</b> · P {r(per.protein)} · F {r(per.fat)} · C {r(per.carbs)}</div>
        </div>
      </>}

      <button className="primary wide" style={{ marginTop: 16 }} disabled={!canSave} onClick={save}>Save recipe</button>
    </div></div>
  );
}
