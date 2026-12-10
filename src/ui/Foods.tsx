import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { searchLocal } from '../lib/sources';
import { FoodForm } from './FoodForm';
import { CookedConverter } from './CookedConverter';
import type { Food } from '../lib/types';

const r = Math.round;
type Filter = 'mine' | 'fav' | 'all';

/** Your own food database: add foods that are missing elsewhere, fix values, set portions. */
export function FoodsPage() {
  const [filter, setFilter] = useState<Filter>('mine');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<Partial<Food> | null>(null);
  const [cooking, setCooking] = useState(false);
  const list = useLiveQuery(async () => {
    if (filter === 'all') return q.trim() ? searchLocal(q, 60) : [];
    const base = filter === 'mine' ? await db.foods.filter((f) => f.source === 'manual').toArray() : await db.foods.where('favourite').equals(1).toArray();
    const t = q.toLowerCase().split(/\s+/).filter(Boolean);
    return base.filter((f) => t.every((w) => `${f.name} ${f.altName ?? ''} ${f.brand ?? ''}`.toLowerCase().includes(w))).sort((a, b) => a.name.localeCompare(b.name));
  }, [filter, q], [] as Food[]);
  const mineCount = useLiveQuery(() => db.foods.filter((f) => f.source === 'manual').count(), [], 0);

  if (cooking) return <CookedConverter onClose={() => setCooking(false)} onSaved={() => { setCooking(false); setFilter('mine'); setQ(''); }} />;
  if (form) return <FoodForm key={form.id ?? 'new'} initial={form} onCancel={() => setForm(null)} onSaved={() => setForm(null)} />;
  const tag = (f: Food) => (f.source === 'nevo' ? 'NEVO' : f.source === 'off' ? 'Open Food Facts' : f.source === 'usda' ? 'USDA' : 'My food');
  return (
    <>
      <div className="row"><h1 className="grow">Foods</h1><button onClick={() => setCooking(true)}>🍚 Dry → cooked</button><button className="primary" onClick={() => setForm({})}>+ New food</button></div>
      <div className="seg" style={{ marginBottom: 10 }}>
        <button className={filter === 'mine' ? 'on' : ''} onClick={() => setFilter('mine')}>My foods ({mineCount})</button>
        <button className={filter === 'fav' ? 'on' : ''} onClick={() => setFilter('fav')}>★ Favourites</button>
        <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All foods</button></div>
      <input type="search" placeholder={filter === 'all' ? 'Search every food in your database…' : 'Filter…'} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="card" style={{ padding: '0 16px', marginTop: 12 }}>
        {list.map((f) => (
          <div key={f.id} className="item row">
            <div className="grow" onClick={() => setForm(f.source === 'manual' ? f : { ...f, id: undefined, name: f.name, source: 'manual' })} style={{ cursor: 'pointer' }}>
              <div className="ell">{f.name}{f.brand ? <span className="mute"> · {f.brand}</span> : null}</div>
              <div className="mute small">{tag(f)} · {r(f.per100g.kcal)} kcal · P {r(f.per100g.protein)} · F {r(f.per100g.fat)} · C {r(f.per100g.carbs)} /100 g{f.servings.length ? ` · ${f.servings.map((s) => `${s.label} ${r(s.grams)} g`).join(', ')}` : ''}{f.cookedFrom ? ` · cooked: ${r(f.cookedFrom.dryGrams)} g dry → ${r(f.cookedFrom.cookedGrams)} g` : ''}</div>
            </div>
            <button className="ghost" aria-label="favourite" onClick={() => db.foods.update(f.id!, { favourite: f.favourite ? 0 : 1 })}>{f.favourite ? '★' : '☆'}</button>
            {f.source === 'manual' && <button className="ghost danger" aria-label="delete" onClick={() => confirm(`Delete “${f.name}”? Past log entries keep their values.`) && db.foods.delete(f.id!)}>🗑</button>}
          </div>))}
        {!list.length && <div className="mute" style={{ padding: '14px 0' }}>{filter === 'mine' ? 'Nothing here yet. Add a food that’s missing from the database and it will show up in search and recents like any other.' : filter === 'fav' ? 'Star a food to keep it here.' : 'Type to search all foods.'}</div>}
      </div>
      {filter === 'all' && <div className="mute small">Tapping a NEVO, Open Food Facts or USDA food opens an editable copy saved to My foods. The original stays unchanged.</div>}
    </>
  );
}
