import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { TodayPage } from './Today';
import { WeightPage } from './Weight';
import { RecipesPage } from './Recipes';
import { FoodsPage } from './Foods';
import { SettingsPage } from './Settings';
import { AddFlow } from './Add';
import { ErrorBoundary } from './ErrorBoundary';
import { ProfileForm } from './ProfileForm';
import { getSettings } from '../lib/db';
import { ensureNevo } from '../lib/sources';
import { requestPersistence } from '../lib/backup';
import { today } from '../lib/calc';
import { mealForNow } from '../lib/log';
import type { Meal } from '../lib/types';

type Tab = 'today' | 'weight' | 'recipes' | 'foods' | 'settings';
const TABS: [Tab, string, string][] = [['today', '🍽', 'Today'], ['weight', '⚖️', 'Weight'], ['recipes', '📖', 'Recipes'], ['foods', '🥫', 'Foods'], ['settings', '👤', 'Profile']];

export function App() {
  const [tab, setTab] = useState<Tab>('today');
  const [date, setDate] = useState(today());
  const [adding, setAdding] = useState<Meal | null>(null);
  const settings = useLiveQuery(getSettings, []);
  useEffect(() => { ensureNevo().catch(() => {}); requestPersistence(); }, []); // loads bundled NEVO into IndexedDB on first run

  if (!settings) return null;
  if (!settings.profileDone) return <ProfileForm initial={settings} intro submitLabel="Start tracking" onDone={() => {}} />;
  return (
    <>
      <ErrorBoundary key={tab}>
        {tab === 'today' && <TodayPage date={date} setDate={setDate} onAdd={(m) => setAdding(m)} />}
        {tab === 'weight' && <WeightPage />}
        {tab === 'recipes' && <RecipesPage date={date} />}
        {tab === 'foods' && <FoodsPage />}
        {tab === 'settings' && <SettingsPage />}
      </ErrorBoundary>
      {tab === 'today' && <button className="primary fab" aria-label="Add food" onClick={() => setAdding(mealForNow())}>+</button>}
      {adding && <AddFlow date={date} initialMeal={adding} onClose={() => setAdding(null)} />}
      <nav className="tabs"><div>{TABS.map(([k, i, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><span className="ti">{i}</span>{l}</button>)}</div></nav>
    </>
  );
}
