import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings, DEFAULT_SETTINGS } from '../lib/db';
import { adaptiveTdee, addDays, formulaTdee, macroTargets, movingAverage, today, sumNutrients } from '../lib/calc';

export const useSettings = () => useLiveQuery(getSettings, [], DEFAULT_SETTINGS);

/** Targets: kcal from adaptive TDEE (if enabled + enough data) else formula, plus goal delta; macros per spec. */
export function useTargets() {
  const s = useSettings();
  const data = useLiveQuery(async () => {
    const end = today(), start = addDays(end, -27);
    const [weights, entries] = await Promise.all([db.weights.orderBy('date').toArray(), db.entries.where('date').between(start, end, true, true).toArray()]);
    return { weights, entries };
  }, [], undefined);
  if (!data) return undefined;
  const avgs = movingAverage(data.weights);
  const weightKg = avgs.length ? avgs[avgs.length - 1].avg : 75;
  const formula = formulaTdee(s, weightKg);
  const intake: Record<string, number> = {};
  data.entries.forEach((e) => (intake[e.date] = (intake[e.date] ?? 0) + e.nutrients.kcal));
  const adaptive = adaptiveTdee(data.weights, intake, formula, today());
  const tdee = s.useAdaptive ? adaptive.tdee : formula;
  const targets = macroTargets(tdee + s.goalKcalDelta, weightKg, s.proteinPerKg, s.fatPct);
  return { targets, tdee, formula, adaptive, weightKg, hasWeight: avgs.length > 0, settings: s };
}

export const useDayEntries = (date: string) => useLiveQuery(() => db.entries.where('date').equals(date).sortBy('createdAt'), [date], []);
export { sumNutrients };
