import { describe, it, expect } from 'vitest';
import { cookedPer100g, dryEquivalent, per100gToTotal, suggestPortion, goalPlan, mealTargets, formulaTdee, macroTargets, movingAverage, weightSlope, adaptiveTdee, addDays } from './calc';

describe('formulaTdee', () => {
  it('matches the spec formula for men and women', () => {
    expect(formulaTdee({ sex: 'male', age: 30, heightCm: 180, activity: 1.55 }, 80)).toBeCloseTo((800 + 1125 - 150 + 5) * 1.55);
    expect(formulaTdee({ sex: 'female', age: 30, heightCm: 165, activity: 1.375 }, 60)).toBeCloseTo((600 + 1031.25 - 150 - 161) * 1.375);
  });
});
describe('macroTargets', () => {
  it('computes P, F, C per spec', () => {
    const m = macroTargets(2500, 80, 2.0, 0.25);
    expect(m.protein).toBe(160);
    expect(m.fat).toBeCloseTo((0.25 * 2500) / 9);
    expect(m.carbs).toBeCloseTo((2500 - 640 - 625) / 4);
  });
});
describe('weight trend', () => {
  const ws = Array.from({ length: 28 }, (_, i) => ({ date: addDays('2026-01-01', i), kg: 80 - i * 0.05 }));
  it('moving average lags a falling series', () => {
    const ma = movingAverage(ws, 7);
    expect(ma[27].avg).toBeGreaterThan(ma[27].kg);
  });
  it('slope is exact on linear data', () => expect(weightSlope(ws)).toBeCloseTo(-0.05));
  it('adaptive TDEE = intake + deficit implied by weight loss', () => {
    const intake: Record<string, number> = {};
    ws.forEach((w) => (intake[w.date] = 2000));
    const r = adaptiveTdee(ws, intake, 2500, ws[27].date);
    expect(r.observed).toBeCloseTo(2000 + 0.05 * 7700);
    expect(r.confidence).toBe(1);
  });
  it('falls back to formula with too little data', () => {
    expect(adaptiveTdee(ws.slice(0, 3), { '2026-01-01': 2000 }, 2500, '2026-01-03').tdee).toBe(2500);
  });
});

describe('goalPlan', () => {
  const base = { today: '2026-01-01', tdee: 2600, sex: 'male' as const };
  it('cutting lowers calories, bulking raises them', () => {
    const cut = goalPlan({ ...base, currentKg: 85, goalKg: 80, goalDate: '2026-03-27' }); // 5 kg in 85 d
    const bulk = goalPlan({ ...base, currentKg: 70, goalKg: 73, goalDate: '2026-05-21' });
    expect(cut.mode).toBe('cut'); expect(cut.deltaKcal).toBeLessThan(0); expect(cut.deltaKcal).toBeCloseTo(-(5 * 7700) / 85, 0);
    expect(bulk.mode).toBe('bulk'); expect(bulk.deltaKcal).toBeGreaterThan(0);
  });
  it('limits an unrealistic deadline and gives a realistic date', () => {
    const p = goalPlan({ ...base, currentKg: 85, goalKg: 75, goalDate: '2026-01-15' });
    expect(p.capped).toBe(true); expect(p.deltaKcal).toBeCloseTo(-(0.01 * 85 * 7700) / 7, 0); expect(p.realisticDate! > '2026-01-15').toBe(true);
  });
  it('never drops below a minimum intake', () => {
    const p = goalPlan({ ...base, tdee: 1700, currentKg: 85, goalKg: 75, goalDate: '2026-01-15' });
    expect(1700 + p.deltaKcal).toBeGreaterThanOrEqual(1500);
  });
  it('maintains when at goal', () => expect(goalPlan({ ...base, currentKg: 80, goalKg: 80.1, goalDate: '2026-03-01' }).deltaKcal).toBe(0));
});
describe('mealTargets', () => {
  it('splits and normalises', () => {
    const m = mealTargets({ kcal: 2000, protein: 150, fat: 60, carbs: 200 }, { breakfast: 1, lunch: 1, dinner: 2, snack: 0 });
    expect(m.dinner.kcal).toBe(1000); expect(m.breakfast.protein).toBe(37.5);
  });
});

describe('suggestPortion', () => {
  const target = { kcal: 650, protein: 45, fat: 20, carbs: 70 };
  it('splits a big dish into the number of servings closest to the target', () => {
    const p = suggestPortion({ kcal: 2000, protein: 150, fat: 60, carbs: 220 }, target, 1500);
    expect(p.servings).toBe(3); expect(p.perServing.kcal).toBeCloseTo(666.7, 0); expect(p.gramsPerServing).toBe(500);
  });
  it('exact grams hit the kcal target', () => {
    const p = suggestPortion({ kcal: 2000, protein: 150, fat: 60, carbs: 220 }, target, 1500);
    expect(p.exactGrams).toBeCloseTo(1500 * 0.325); expect(p.exactNutrients.kcal).toBeCloseTo(650);
  });
  it('one serving when the whole dish is smaller than a meal', () => {
    const p = suggestPortion({ kcal: 400, protein: 30, fat: 10, carbs: 50 }, target, 500);
    expect(p.servings).toBe(1); expect(p.exactGrams).toBe(500);
  });
  it('prefers more protein when calories tie', () => {
    // 1300 kcal: 2 servings = 650 each. protein 60 total => 30/serving (short) vs 1 serving => 1300 kcal (way over)
    expect(suggestPortion({ kcal: 1300, protein: 100, fat: 40, carbs: 140 }, target, 800).servings).toBe(2);
  });
});

describe('dry to cooked', () => {
  const dryRice = { kcal: 360, protein: 7, fat: 0.6, carbs: 79 };
  it('100 g dry -> 300 g cooked gives a third of the density', () => {
    const c = cookedPer100g(dryRice, 100, 300);
    expect(c.kcal).toBeCloseTo(120); expect(c.protein).toBeCloseTo(7 / 3);
  });
  it('eating all the cooked rice equals the nutrients of the dry rice put in', () => {
    const c = cookedPer100g(dryRice, 100, 300);
    expect(per100gToTotal(c, 300).kcal).toBeCloseTo(360);
    expect(per100gToTotal(c, 150).kcal).toBeCloseTo(180); // half the pot
  });
  it('works for foods that lose weight (raw 100 g chicken -> 70 g)', () => {
    expect(cookedPer100g({ kcal: 110, protein: 23, fat: 1.5, carbs: 0 }, 100, 70).protein).toBeCloseTo(32.86, 1);
  });
  it('dry equivalent of what was eaten', () => expect(dryEquivalent(150, 100, 300)).toBe(50));
});
