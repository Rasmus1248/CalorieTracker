import { useState } from 'react';
import { TodayPage } from './Today';
import { WeightPage } from './Weight';
import { RecipesPage } from './Recipes';
import { SettingsPage } from './Settings';
import { AddFlow } from './Add';
import { today } from '../lib/calc';
import { mealForNow } from '../lib/log';
import type { Meal } from '../lib/types';

type Tab = 'today' | 'weight' | 'recipes' | 'settings';
const TABS: [Tab, string][] = [['today', '🍽 Today'], ['weight', '⚖️ Weight'], ['recipes', '📖 Recipes'], ['settings', '⚙️ Settings']];

export function App() {
  const [tab, setTab] = useState<Tab>('today');
  const [date, setDate] = useState(today());
  const [adding, setAdding] = useState<Meal | null>(null);
  return (
    <>
      {tab === 'today' && <TodayPage date={date} setDate={setDate} onAdd={(m) => setAdding(m)} />}
      {tab === 'weight' && <WeightPage />}
      {tab === 'recipes' && <RecipesPage date={date} />}
      {tab === 'settings' && <SettingsPage />}
      {tab === 'today' && <button className="primary fab" aria-label="Add food" onClick={() => setAdding(mealForNow())}>+</button>}
      {adding && <AddFlow date={date} initialMeal={adding} onClose={() => setAdding(null)} />}
      <nav className="tabs"><div>{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div></nav>
    </>
  );
}
