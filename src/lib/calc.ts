import type { Meal, Nutrients, Settings, WeightEntry } from './types';

export const ACTIVITY = [
  { label: 'Lightly active (1–3 days/week)', f: 1.375 },
  { label: 'Moderately active (3–5 days/week)', f: 1.55 },
  { label: 'Very active (6–7 days/week)', f: 1.725 },
  { label: 'Extra active (physical job + hard training)', f: 1.9 },
] as const;

/** TDEE = (10W + 6.25H − 5A + S) · f, S = +5 men / −161 women. */
export function formulaTdee(s: Pick<Settings, 'sex' | 'age' | 'heightCm' | 'activity'>, weightKg: number): number {
  const S = s.sex === 'male' ? 5 : -161;
  return (10 * weightKg + 6.25 * s.heightCm - 5 * s.age + S) * s.activity;
}

export interface MacroTargets { kcal: number; protein: number; fat: number; carbs: number }

/** P = ppk·W (g); F = fatPct·kcal / 9 (g); C = (kcal − 4P − 9F) / 4 (g). */
export function macroTargets(kcal: number, weightKg: number, proteinPerKg: number, fatPct: number): MacroTargets {
  const protein = proteinPerKg * weightKg;
  const fat = (fatPct * kcal) / 9;
  const carbs = Math.max(0, (kcal - 4 * protein - 9 * fat) / 4);
  return { kcal, protein, fat, carbs };
}

export const scale = (n: Nutrients, factor: number): Nutrients => ({
  kcal: n.kcal * factor, protein: n.protein * factor, fat: n.fat * factor, carbs: n.carbs * factor,
});
export const per100gToTotal = (n: Nutrients, grams: number) => scale(n, grams / 100);
export const sumNutrients = (list: Nutrients[]): Nutrients =>
  list.reduce((a, n) => ({ kcal: a.kcal + n.kcal, protein: a.protein + n.protein, fat: a.fat + n.fat, carbs: a.carbs + n.carbs }),
    { kcal: 0, protein: 0, fat: 0, carbs: 0 });

// ---------- dates ----------
export const toDateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => toDateStr(new Date());
export const parseDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = parseDate(s); d.setDate(d.getDate() + n); return toDateStr(d); };
export const daysBetween = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 864e5);

// ---------- weight trend ----------
/** Trailing moving average over a calendar window (default 7 days), using only days that have a weigh-in. */
export function movingAverage(weights: WeightEntry[], windowDays = 7): { date: string; kg: number; avg: number }[] {
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((w) => {
    const inWin = sorted.filter((x) => { const d = daysBetween(x.date, w.date); return d >= 0 && d < windowDays; });
    return { date: w.date, kg: w.kg, avg: inWin.reduce((s, x) => s + x.kg, 0) / inWin.length };
  });
}

/** Least-squares slope in kg/day over the given weigh-ins. Returns null if < 2 distinct days. */
export function weightSlope(weights: WeightEntry[]): number | null {
  if (weights.length < 2) return null;
  const t0 = weights[0].date;
  const xs = weights.map((w) => daysBetween(t0, w.date));
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = weights.reduce((a, w) => a + w.kg, 0) / n;
  const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  if (den === 0) return null;
  return xs.reduce((a, x, i) => a + (x - mx) * (weights[i].kg - my), 0) / den;
}

export const KCAL_PER_KG = 7700;

export interface AdaptiveResult {
  tdee: number;            // blended estimate
  observed: number | null; // pure intake-vs-trend estimate
  confidence: number;      // 0..1 weight given to observed
  loggedDays: number; weighIns: number; slopeKgPerWeek: number | null; avgIntake: number | null;
}

/**
 * Adaptive TDEE: observed = avgIntake − slope·7700 over the last `windowDays`.
 * Only days with logged food count toward avg intake (a day with no logging is "unknown", not 0 kcal).
 * Shrunk toward the formula estimate until there is enough data (needs ≥ 7 logged days & ≥ 4 weigh-ins; full trust at 21 days).
 */
export function adaptiveTdee(
  weights: WeightEntry[], intakeByDate: Record<string, number>, formula: number, end: string, windowDays = 28,
): AdaptiveResult {
  const start = addDays(end, -(windowDays - 1));
  const w = weights.filter((x) => x.date >= start && x.date <= end).sort((a, b) => a.date.localeCompare(b.date));
  const days = Object.entries(intakeByDate).filter(([d, k]) => d >= start && d <= end && k > 300);
  const slope = weightSlope(w);
  const base = { loggedDays: days.length, weighIns: w.length, slopeKgPerWeek: slope === null ? null : slope * 7 };
  if (slope === null || days.length < 7 || w.length < 4) return { ...base, tdee: formula, observed: null, confidence: 0, avgIntake: null };
  const avgIntake = days.reduce((a, [, k]) => a + k, 0) / days.length;
  const observed = avgIntake - slope * KCAL_PER_KG;
  const confidence = Math.min(1, (days.length - 6) / 15);
  return { ...base, tdee: confidence * observed + (1 - confidence) * formula, observed, confidence, avgIntake };
}

// ---------- weight goal planning (cut / bulk / maintain) ----------
export interface GoalPlan {
  mode: 'cut' | 'bulk' | 'maintain';
  kgToGo: number;           // signed: negative = lose
  daysLeft: number;
  requestedDelta: number;   // kcal/day needed to hit the date exactly (signed)
  deltaKcal: number;        // kcal/day actually applied after safety limits (signed)
  weeklyKg: number;         // expected change per week at deltaKcal (signed)
  capped: boolean;          // the goal date is too aggressive; pace was limited
  realisticDate: string | null; // when you'd arrive at the capped pace
}

/** Max safe pace: cutting ≤ 1 % body weight/week, bulking ≤ 0.5 %/week, and never below a minimum intake. */
export function goalPlan(o: { currentKg: number; goalKg: number; goalDate: string; today: string; tdee: number; sex: 'male' | 'female' }): GoalPlan {
  const kgToGo = o.goalKg - o.currentKg;
  const daysLeft = o.goalDate ? Math.max(0, daysBetween(o.today, o.goalDate)) : 0;
  if (Math.abs(kgToGo) < 0.25 || !o.goalDate) {
    return { mode: 'maintain', kgToGo, daysLeft, requestedDelta: 0, deltaKcal: 0, weeklyKg: 0, capped: false, realisticDate: null };
  }
  const cut = kgToGo < 0;
  const requested = (kgToGo * KCAL_PER_KG) / Math.max(1, daysLeft);
  const minIntake = o.sex === 'male' ? 1500 : 1200;
  const cap = cut ? Math.max(0, Math.min((0.01 * o.currentKg * KCAL_PER_KG) / 7, o.tdee - minIntake)) : (0.005 * o.currentKg * KCAL_PER_KG) / 7;
  const mag = Math.min(Math.abs(requested), cap);
  const delta = (cut ? -1 : 1) * mag;
  const capped = Math.abs(requested) > cap + 0.5;
  const realisticDate = capped && mag > 0 ? addDays(o.today, Math.ceil((Math.abs(kgToGo) * KCAL_PER_KG) / mag)) : null;
  return { mode: cut ? 'cut' : 'bulk', kgToGo, daysLeft, requestedDelta: requested, deltaKcal: delta, weeklyKg: (delta * 7) / KCAL_PER_KG, capped, realisticDate };
}

/** Split daily targets over meals; shares are normalised so they always add up to 100 %. */
export function mealTargets(daily: MacroTotals, split: Record<Meal, number>): Record<Meal, MacroTotals> {
  const total = Object.values(split).reduce((a, b) => a + b, 0) || 1;
  const out = {} as Record<Meal, MacroTotals>;
  (Object.keys(split) as Meal[]).forEach((m) => {
    const f = split[m] / total;
    out[m] = { kcal: daily.kcal * f, protein: daily.protein * f, fat: daily.fat * f, carbs: daily.carbs * f };
  });
  return out;
}
type MacroTotals = { kcal: number; protein: number; fat: number; carbs: number };

// ---------- recipe portioning ----------
export interface PortionSuggestion {
  servings: number;            // how many equal portions to split the dish into
  perServing: Nutrients;
  gramsPerServing: number;     // of the finished dish
  exactGrams: number;          // grams of the finished dish that hit the meal's kcal target exactly
  exactNutrients: Nutrients;
}

/**
 * Suggest the best number of equal servings so one serving lands closest to the meal target (calories first; falling
 * short of the protein target is penalised). Also gives the exact amount of finished dish that equals the kcal target.
 */
export function suggestPortion(total: Nutrients, target: Nutrients, dishGrams: number): PortionSuggestion {
  let best = 1, bestScore = Infinity;
  if (target.kcal > 0 && total.kcal > 0) {
    for (let n = 1; n <= 24; n++) {
      const kcalErr = Math.abs(total.kcal / n - target.kcal) / target.kcal;
      const protShort = target.protein > 0 ? Math.max(0, target.protein - total.protein / n) / target.protein : 0;
      const score = kcalErr + 0.5 * protShort;
      if (score < bestScore - 1e-9) { bestScore = score; best = n; }
    }
  }
  const f = target.kcal > 0 && total.kcal > 0 ? Math.min(1, target.kcal / total.kcal) : 1;
  return { servings: best, perServing: scale(total, 1 / best), gramsPerServing: dishGrams / best, exactGrams: dishGrams * f, exactNutrients: scale(total, f) };
}

// ---------- dry/raw -> cooked conversion ----------
/**
 * Cooking changes weight (water in or out) but not the nutrients. If `dryGrams` of food weigh `cookedGrams` afterwards,
 * the cooked food has per-100 g values of dry × dryGrams / cookedGrams.
 */
export function cookedPer100g(dryPer100g: Nutrients, dryGrams: number, cookedGrams: number): Nutrients {
  return cookedGrams > 0 ? scale(dryPer100g, dryGrams / cookedGrams) : { kcal: 0, protein: 0, fat: 0, carbs: 0 };
}
/** How many grams of dry food are in `cookedEaten` grams of the cooked food. */
export const dryEquivalent = (cookedEaten: number, dryGrams: number, cookedGrams: number) => (cookedGrams > 0 ? (cookedEaten * dryGrams) / cookedGrams : 0);
