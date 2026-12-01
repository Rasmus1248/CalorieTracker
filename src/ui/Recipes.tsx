import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { generateRecipe, hasRecipeKey } from '../lib/recipeGen';
import { logRecipe, mealForNow, recipePerServing } from '../lib/log';
import { useSettings, useTargets } from './hooks';
import type { Recipe } from '../lib/types';

const r = Math.round;

export function RecipesPage({ date }: { date: string }) {
  const recipes = useLiveQuery(async () => (await db.recipes.toArray()).sort((a, b) => b.createdAt - a.createdAt), [], []);
  const s = useSettings(); const t = useTargets();
  const [prompt, setPrompt] = useState('');
  const [draft, setDraft] = useState<Recipe | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  const gen = async () => {
    setBusy(true); setErr('');
    try { setDraft(await generateRecipe(prompt, { settings: s, proteinPerServing: t ? t.targets.protein / 4 : undefined })); }
    catch (e: any) { setErr(e.message ?? 'Failed'); }
    setBusy(false);
  };
  const add = async (rc: Recipe) => { await logRecipe(rc, 1, mealForNow(), date); setToast(`Logged 1 serving of ${rc.name}`); setTimeout(() => setToast(''), 2500); };

  const View = ({ rc, saved }: { rc: Recipe; saved: boolean }) => {
    const p = recipePerServing(rc);
    return <div className="card">
      <div className="row"><div className="grow"><b>{rc.name}</b><div className="mute small">{rc.servings} servings · per serving {r(p.kcal)} kcal · P {r(p.protein)} · F {r(p.fat)} · C {r(p.carbs)}</div></div></div>
      {(!saved || open === rc.id) && <>
        <ul className="small">{rc.ingredients.map((i, k) => <li key={k}>{i.name} — {r(i.grams)} g ({r(i.nutrients.kcal)} kcal)</li>)}</ul>
        {rc.steps.length > 0 && <ol className="small">{rc.steps.map((st, k) => <li key={k}>{st}</li>)}</ol>}
        {!saved && <div className="mute small">Nutrition is an AI estimate. Check it before relying on it.</div>}
      </>}
      <div className="row" style={{ marginTop: 8 }}>
        {saved ? <><button className="ghost" onClick={() => setOpen(open === rc.id ? null : rc.id!)}>{open === rc.id ? 'Hide' : 'Details'}</button>
          <button className="ghost danger" onClick={() => db.recipes.delete(rc.id!)}>Delete</button><button className="primary right" onClick={() => add(rc)}>Log 1 serving</button></>
          : <><button className="ghost" onClick={() => setDraft(null)}>Discard</button><button className="primary right" onClick={async () => { await db.recipes.add(rc); setDraft(null); }}>Save recipe</button></>}
      </div></div>;
  };

  return (
    <>
      <h1>Recipes</h1>
      <div className="card">
        <label style={{ marginTop: 0 }}>What would you like to eat?</label>
        <textarea rows={2} placeholder="e.g. high-protein vegetarian dinner with lentils, under 600 kcal" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <div className="row" style={{ marginTop: 10 }}><span className="mute small grow">{hasRecipeKey(s) ? `Using ${s.recipeProvider === 'gemini' ? 'Google Gemini' : 'Anthropic Claude'} with your own key.` : 'Add an API key in Profile to enable.'}</span>
          <button className="primary" disabled={busy || !prompt.trim() || !hasRecipeKey(s)} onClick={gen}>{busy ? 'Cooking…' : 'Generate'}</button></div>
        {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
      </div>
      {draft && <View rc={draft} saved={false} />}
      <h2>Saved</h2>
      {recipes.map((rc) => <View key={rc.id} rc={rc} saved />)}
      {!recipes.length && <div className="mute">No saved recipes yet.</div>}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
