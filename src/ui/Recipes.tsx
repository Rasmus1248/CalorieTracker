import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { generateRecipe, hasRecipeKey } from '../lib/recipeGen';
import { logRecipeGrams, mealForNow, recipeDishGrams, recipePerServing } from '../lib/log';
import { RecipePortion } from './RecipePortion';
import { useDayEntries, useSettings, useTargets } from './hooks';
import { sumNutrients } from '../lib/calc';
import { RecipeBuilder } from './RecipeBuilder';
import type { Meal } from '../lib/types';
import type { Recipe } from '../lib/types';

const r = Math.round;

export function RecipesPage({ date }: { date: string }) {
  const recipes = useLiveQuery(async () => (await db.recipes.toArray()).sort((a, b) => b.createdAt - a.createdAt), [], []);
  const s = useSettings(); const t = useTargets();
  const [prompt, setPrompt] = useState('');
  const [meal, setMeal] = useState<Meal>(mealForNow());
  const dayEntries = useDayEntries(date);
  const [draft, setDraft] = useState<Recipe | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [toast, setToast] = useState('');
  const [logging, setLogging] = useState<Recipe | null>(null);
  const [building, setBuilding] = useState<{ initial?: Recipe } | null>(null);

  const gen = async () => {
    setBusy(true); setErr('');
    try { setDraft(await generateRecipe(prompt, {
      settings: s, meal, goal: t?.plan.mode, mealTarget: t?.meals[meal], dayTarget: t?.targets,
      dayRemaining: t && (() => { const g = sumNutrients(dayEntries.map((e) => e.nutrients)); const d = t.targets; return { kcal: Math.max(0, d.kcal - g.kcal), protein: Math.max(0, d.protein - g.protein), fat: Math.max(0, d.fat - g.fat), carbs: Math.max(0, d.carbs - g.carbs) }; })(),
    })); }
    catch (e: any) { setErr(e.message ?? 'Failed'); }
    setBusy(false);
  };
  const add = async (rc: Recipe, grams: number) => { await logRecipeGrams(rc, grams, mealForNow(), date); setLogging(null); setToast(`Logged ${Math.round(grams)} g of ${rc.name}`); setTimeout(() => setToast(''), 2500); };

  const View = ({ rc, saved }: { rc: Recipe; saved: boolean }) => {
    const p = recipePerServing(rc);
    const dish = rc.cookedGrams ?? rc.ingredients.reduce((a, i) => a + i.grams, 0);
    return <div className="card">
      <div className="row"><div className="grow"><b>{rc.name}</b><div className="mute small">{rc.servings} servings{dish > 0 ? ` of ~${r(dish / rc.servings)} g` : ''} · per serving {r(p.kcal)} kcal · P {r(p.protein)} · F {r(p.fat)} · C {r(p.carbs)}</div></div></div>
      {(!saved || open === rc.id) && <>
        <ul className="small">{rc.ingredients.map((i, k) => <li key={k}>{i.name} — {r(i.grams)} g ({r(i.nutrients.kcal)} kcal)</li>)}</ul>
        {rc.notes && <div className="small" style={{ background: 'var(--accent-soft)', borderRadius: 10, padding: '8px 10px', margin: '8px 0' }}>💡 {rc.notes}</div>}
        {rc.steps.length > 0 && <ol className="small">{rc.steps.map((st, k) => <li key={k}>{st}</li>)}</ol>}
        {!saved && <div className="mute small">Nutrition is an AI estimate. Check it before relying on it.</div>}
      </>}
      <div className="row" style={{ marginTop: 8 }}>
        {saved ? <><button className="ghost" onClick={() => setOpen(open === rc.id ? null : rc.id!)}>{open === rc.id ? 'Hide' : 'Details'}</button>
          <button className="ghost" onClick={() => setBuilding({ initial: rc })}>Edit</button><button className="ghost danger" onClick={() => confirm(`Delete “${rc.name}”?`) && db.recipes.delete(rc.id!)}>Delete</button><button className="primary right" onClick={() => setLogging(rc)} disabled={recipeDishGrams(rc) <= 0}>Log…</button></>
          : <><button className="ghost" onClick={() => setDraft(null)}>Discard</button><button className="ghost" onClick={() => setBuilding({ initial: rc })}>Edit & portion</button><button className="primary right" onClick={async () => { await db.recipes.add(rc); setDraft(null); }}>Save recipe</button></>}
      </div></div>;
  };

  return (
    <>
      <div className="row"><h1 className="grow">Recipes</h1><button className="primary" onClick={() => setBuilding({})}>+ Build your own</button></div>
      <div className="card">
        <label style={{ marginTop: 0 }}>What would you like to eat?</label>
        <textarea rows={2} placeholder="e.g. chicken and rice, or: Mediterranean vegetarian dinner with lentils" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <div className="row" style={{ marginTop: 8 }}>
          <select value={meal} onChange={(e) => setMeal(e.target.value as Meal)} style={{ width: 'auto' }}>{(['breakfast', 'lunch', 'dinner', 'snack'] as Meal[]).map((m) => <option key={m}>{m}</option>)}</select>
          {t && <span className="mute small">Aims for ~{Math.round(t.meals[meal].kcal)} kcal · {Math.round(t.meals[meal].protein)} g protein per serving</span>}</div>
        <div className="row" style={{ marginTop: 10 }}><span className="mute small grow">{hasRecipeKey(s) ? `Using ${s.recipeProvider === 'gemini' ? 'Google Gemini' : 'Anthropic Claude'} with your own key.` : 'Add an API key in Profile to enable.'}</span>
          <button className="primary" disabled={busy || !prompt.trim() || !hasRecipeKey(s)} onClick={gen}>{busy ? 'Cooking…' : 'Generate'}</button></div>
        {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
      </div>
      {draft && <View rc={draft} saved={false} />}
      <h2>Saved</h2>
      {recipes.map((rc) => <View key={rc.id} rc={rc} saved />)}
      {!recipes.length && <div className="mute">No saved recipes yet.</div>}
      {logging && <RecipePortion recipe={logging} targetKcal={t?.meals[mealForNow()].kcal} onClose={() => setLogging(null)} onLog={(g) => add(logging, g)} />}
      {building && <RecipeBuilder initial={building.initial} onClose={(saved) => { if (saved && building.initial && !building.initial.id) setDraft(null); setBuilding(null); }} />}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
