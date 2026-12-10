import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { per100gToTotal } from '../lib/calc';
import { UNIT_G, gramsFor, logFood, logRecipeGrams, recipePerServing } from '../lib/log';
import { RecipePortion } from './RecipePortion';
import { lookupBarcode, saveFood, searchLocal, searchOff, searchUsda } from '../lib/sources';
import { useDayEntries, useSettings, useTargets } from './hooks';
import { sumNutrients } from '../lib/calc';
import { Scanner } from './Scanner';
import { FoodForm } from './FoodForm';
import { CookedConverter } from './CookedConverter';
import type { Food, Meal, Recipe } from '../lib/types';

const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const r = Math.round;

export function AddFlow({ date, initialMeal, onClose }: { date: string; initialMeal: Meal; onClose: () => void }) {
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<'search' | 'scan' | 'manual'>('search');
  const [picked, setPicked] = useState<Food | null>(null);
  const [cooking, setCooking] = useState(false);
  const [pickedRecipe, setPickedRecipe] = useState<Recipe | null>(null);
  const [formInit, setFormInit] = useState<Partial<Food>>({});
  const [toast, setToast] = useState<{ msg: string; undo: () => void } | null>(null);
  const [online, setOnline] = useState<Food[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const settings = useSettings();
  const tg = useTargets();
  const dayEntries = useDayEntries(date);
  const got = sumNutrients(dayEntries.filter((e) => e.meal === meal).map((e) => e.nutrients));
  const sug = tg?.meals[meal];
  const timer = useRef<number | undefined>(undefined);

  const favs = useLiveQuery(() => db.foods.where('favourite').equals(1).toArray(), [], []);
  const recents = useLiveQuery(() => db.foods.orderBy('lastUsed').reverse().filter((f) => !!f.lastUsed).limit(25).toArray(), [], []);
  const meals = useLiveQuery(() => db.recipes.orderBy('name').toArray(), [], []);
  const local = useLiveQuery(() => searchLocal(q), [q], []);
  useEffect(() => { setOnline([]); setMsg(''); }, [q]);

  const flash = (m: string, undo: () => void) => { setToast({ msg: m, undo }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), 4000); };

  /** ONE TAP: log with the last-used portion (or first serving, or 100 g). */
  const quickLog = async (f: Food) => {
    const p = f.lastPortion ?? (f.servings[0] ? { qty: 1, unit: f.servings[0].label } : { qty: 100, unit: UNIT_G });
    const id = await logFood(f, p.qty, p.unit, meal, date);
    flash(`Added ${f.name} · ${r(per100gToTotal(f.per100g, gramsFor(f, p.qty, p.unit)).kcal)} kcal`, () => db.entries.delete(id));
  };
  /** Recipes are logged by grams of the finished dish: tap opens the amount box, prefilled with your last amount. */
  const RecipeRow = ({ m }: { m: Recipe }) => (
    <div className="item row" onClick={() => setPickedRecipe(m)} style={{ cursor: 'pointer' }}>
      <div className="grow">
        <div className="ell">📖 {m.name}</div>
        <div className="mute small">{r(recipePerServing(m).kcal)} kcal/serving · P {r(recipePerServing(m).protein)}{m.lastGrams ? ` · last: ${r(m.lastGrams)} g` : ''}</div></div>
      <span className="ghost" style={{ color: 'var(--accent)' }}>g ›</span>
    </div>);

  const searchOnline = async () => {
    setBusy(true); setMsg('');
    try {
      let res = await searchOff(q);
      if (settings?.usdaKey) res = res.concat(await searchUsda(q, settings.usdaKey));
      setOnline(res); if (!res.length) setMsg('Nothing found online. Try manual entry.');
    } catch { setMsg('Offline or search failed.'); }
    setBusy(false);
  };
  const pick = async (f: Food) => setPicked(f.id ? f : await saveFood(f));
  const onBarcode = async (code: string) => {
    setMode('search'); setBusy(true);
    try { const f = await lookupBarcode(code); if (f) await pick(f); else { setFormInit({ barcode: code }); setMode('manual'); setMsg(`No match for ${code}. Add it manually once and it's remembered.`); } }
    catch { setFormInit({ barcode: code }); setMode('manual'); setMsg('Lookup failed (offline?). Add manually.'); }
    setBusy(false);
  };

  const FoodRow = ({ f, quick }: { f: Food; quick?: boolean }) => (
    <div className="item row">
      <div className="grow" onClick={() => (quick ? quickLog(f) : pick(f))} style={{ cursor: 'pointer' }}>
        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}{f.brand ? <span className="mute"> · {f.brand}</span> : null}</div>
        <div className="mute small">{f.source === 'nevo' ? 'NEVO · ' : f.source === 'off' ? 'OFF · ' : f.source === 'usda' ? 'USDA · ' : ''}{r(f.per100g.kcal)} kcal/100 g · P {r(f.per100g.protein)}{f.lastPortion ? ` · last: ${f.lastPortion.qty} ${f.lastPortion.unit}` : ''}</div>
      </div>
      {f.id && <button className="ghost" aria-label="favourite" onClick={() => db.foods.update(f.id!, { favourite: f.favourite ? 0 : 1 })}>{f.favourite ? '★' : '☆'}</button>}
      <button className="ghost" onClick={() => pick(f)} aria-label="choose portion">✎</button>
    </div>
  );

  return (
    <div className="full"><div>
      <div className="row" style={{ paddingTop: 12 }}>
        <button className="ghost" onClick={onClose}>‹ Done</button>
        <select value={meal} onChange={(e) => setMeal(e.target.value as Meal)} style={{ width: 'auto', marginLeft: 'auto' }}>{MEALS.map((m) => <option key={m}>{m}</option>)}</select>
      </div>
      {sug && <div className="suggest"><b style={{ textTransform: 'capitalize' }}>{meal}</b>: {r(Math.max(0, sug.kcal - got.kcal))} kcal left · {r(Math.max(0, sug.protein - got.protein))} g protein left <span className="mute">(suggested {r(sug.kcal)} kcal · P {r(sug.protein)} · F {r(sug.fat)} · C {r(sug.carbs)})</span></div>}
      {mode === 'search' && <>
        <div className="row" style={{ margin: '10px 0' }}>
          <input autoFocus type="search" placeholder="Search foods…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button onClick={() => setMode('scan')} aria-label="Scan barcode">📷</button>
        </div>
        {busy && <div className="mute">Searching…</div>}
        {msg && <div className="mute" style={{ margin: '6px 0' }}>{msg}</div>}
        {q.trim() ? <>
          {meals.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase())).map((m) => <RecipeRow key={'r' + m.id} m={m} />)}
          {local.map((f) => <FoodRow key={f.id} f={f} />)}
          {online.length > 0 && <h2>Online</h2>}
          {online.map((f, i) => <FoodRow key={i} f={f} />)}
          {q.trim().length >= 2 && !busy && !online.length && <button style={{ width: '100%', marginTop: 10 }} onClick={searchOnline}>🌐 Search online (Open Food Facts{settings?.usdaKey ? ' + USDA' : ''})</button>}
          <button className="ghost" style={{ marginTop: 6 }} onClick={() => { setFormInit({ name: q }); setMode('manual'); }}>+ Add “{q}” to my foods</button>
        </> : <>
          {favs.length > 0 && <><h2>Favourites</h2>{favs.map((f) => <span key={f.id} className="chip" onClick={() => quickLog(f)}>{f.name}</span>)}</>}
          {meals.length > 0 && <><h2>Saved meals & recipes · enter grams</h2>{meals.map((m) => <RecipeRow key={m.id} m={m} />)}</>}
          <h2>Recent — tap to log instantly</h2>
          {recents.map((f) => <FoodRow key={f.id} f={f} quick />)}
          {!recents.length && <div className="mute">Nothing yet. Search, scan a barcode, or create a food — it will show up here next time.</div>}
          <div className="row"><button className="ghost" onClick={() => { setFormInit({}); setMode('manual'); }}>+ New food</button><button className="ghost" onClick={() => setCooking(true)}>🍚 Dry → cooked</button></div>
        </>}
      </>}
      {mode === 'scan' && <Scanner onCode={onBarcode} onCancel={() => setMode('search')} />}
      {mode === 'manual' && <FoodForm key={JSON.stringify(formInit)} initial={formInit} note={msg} onCancel={() => setMode('search')} onSaved={(f) => { setMode('search'); setPicked(f); }} />}
      {picked && <PortionSheet food={picked} onEdit={() => { setFormInit(picked.source === 'manual' ? picked : { ...picked, id: undefined }); setPicked(null); setMode('manual'); }} onClose={() => setPicked(null)} onLog={async (qty, unit) => {
        const id = await logFood(picked, qty, unit, meal, date); setPicked(null); setQ('');
        flash(`Added ${picked.name}`, () => db.entries.delete(id));
      }} />}
      {cooking && <CookedConverter onClose={() => setCooking(false)} onSaved={(f) => { setCooking(false); setPicked(f); }} />}
      {pickedRecipe && <RecipePortion recipe={pickedRecipe} targetKcal={sug ? Math.max(0, sug.kcal - got.kcal) || sug.kcal : undefined} onClose={() => setPickedRecipe(null)}
        onLog={async (g) => { const id = await logRecipeGrams(pickedRecipe, g, meal, date); setPickedRecipe(null); flash(`Added ${pickedRecipe.name}`, () => db.entries.delete(id)); }} />}
      {toast && <div className="toast">{toast.msg}<button onClick={() => { toast.undo(); setToast(null); }}>Undo</button></div>}
    </div></div>
  );
}

function PortionSheet({ food, onLog, onClose, onEdit }: { food: Food; onLog: (qty: number, unit: string) => void; onClose: () => void; onEdit: () => void }) {
  const init = food.lastPortion ?? (food.servings[0] ? { qty: 1, unit: food.servings[0].label } : { qty: 100, unit: UNIT_G });
  const [qty, setQty] = useState(String(init.qty));
  const [unit, setUnit] = useState(init.unit);
  const [servings, setServings] = useState(food.servings);
  const q = parseFloat(qty.replace(',', '.')) || 0;
  const grams = unit === UNIT_G ? q : q * (servings.find((s) => s.label === unit)?.grams ?? 0);
  const n = per100gToTotal(food.per100g, grams);
  const units = [UNIT_G, ...servings.map((s) => s.label)];
  const addServing = async () => {
    const label = prompt('Name of portion (e.g. slice, piece, cup)?')?.trim(); if (!label) return;
    const g = parseFloat(prompt(`How many grams is 1 ${label}?`) ?? ''); if (!(g > 0)) return;
    const next = [...servings, { label, grams: g }]; setServings(next); setUnit(label); setQty('1');
    if (food.id) await db.foods.update(food.id, { servings: next });
  };
  return (
    <div className="sheet" onClick={onClose}><div onClick={(e) => e.stopPropagation()}>
      <h1 style={{ margin: '0 0 2px' }}>{food.name}</h1><div className="mute">{food.brand}</div>
      <form onSubmit={(e) => { e.preventDefault(); if (grams > 0) onLog(q, unit); }}>
        <div className="grid2" style={{ marginTop: 12 }}>
          <input type="text" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus onFocus={(e) => e.target.select()} />
          <select value={unit} onChange={(e) => { setUnit(e.target.value); if (e.target.value === UNIT_G && unit !== UNIT_G) setQty(String(r(grams) || 100)); }}>{units.map((u) => <option key={u}>{u}</option>)}</select>
        </div>
        {food.cookedFrom && unit === UNIT_G && grams > 0 && <div className="mute small" style={{ marginTop: 6 }}>Cooked food: {r(grams)} g ≈ {r((grams * food.cookedFrom.dryGrams) / food.cookedFrom.cookedGrams)} g of dry {food.cookedFrom.name.toLowerCase()}.</div>}
        {unit === UNIT_G && <div style={{ marginTop: 8 }}>{[50, 100, 150, 200, 250].map((g) => <span key={g} className="chip" onClick={() => setQty(String(g))}>{g} g</span>)}</div>}
        <div className="card" style={{ background: 'var(--accent-soft)', border: 'none', marginTop: 10 }}>
          <div className="big">{r(n.kcal)} <span className="mute" style={{ fontSize: '1rem', fontWeight: 400 }}>kcal · {r(grams)} g</span></div>
          <div className="small mute" style={{ marginTop: 4 }}>Protein {r(n.protein)} g · Fat {r(n.fat)} g · Carbs {r(n.carbs)} g</div>
        </div>
        <div className="row"><button type="button" className="ghost" onClick={addServing}>+ slice / piece size</button>
          <button type="button" className="ghost" onClick={onEdit}>{food.source === 'manual' ? '✎ Edit food' : 'Wrong values? Make my own'}</button>
          <button className="primary right" style={{ minWidth: 130 }} disabled={grams <= 0}>Add</button></div>
      </form>
    </div></div>
  );
}
