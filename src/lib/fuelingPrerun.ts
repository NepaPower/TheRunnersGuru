/**
 * Pre-run meal for the race-day cheat sheet: how much carbohydrate and fluid to take in before the start,
 * scaled to body weight and run length, with example plates built from foods the page already knows.
 *
 * The ranges follow general sports-nutrition guidance: roughly 1 to 4 g of carbohydrate per kg of body
 * weight in the 1 to 4 hours before a longer effort, and about 5 to 7 ml of fluid per kg, sipped slowly,
 * from about 4 hours before. This takes the lower and middle part of the carbohydrate range so the
 * stomach stays comfortable. Not medical advice: a starting point to try in training.
 */

import { lbToKg } from './fueling';
import { HOMEMADE_FOODS, NEPAL_FOODS } from './fuelingFoods';

export interface PrerunPart {
  text: string;
  carbsG: number;
}

export interface PrerunPlate {
  title: string;
  parts: PrerunPart[];
  carbsG: number;
}

export interface PrerunPlan {
  mealHoursBefore: number;
  gPerKg: { low: number; high: number };
  carbsG: { low: number; high: number };
  fluidMl: { low: number; high: number };
  topUpMinutesBefore: string;
  topUpCarbsG: { low: number; high: number };
  plates: PrerunPlate[];
  /** The carb range expressed as a number of the example plates (half-plate steps). */
  platesWorth: { low: number; high: number };
}

const ALL_FOODS = [...HOMEMADE_FOODS, ...NEPAL_FOODS];
const unit = (id: string): number => {
  const f = ALL_FOODS.find((x) => x.id === id);
  if (!f) throw new Error(`fuelingPrerun: unknown food ${id}`);
  return f.carbsG;
};

// Foods that are only used for the cheat sheet's example plates. All approximate; check your own pack.
const OATMEAL_CUP_G = 27; // 1 cup cooked oatmeal; databases give about 19 to 28 g depending on type
const BAGEL_G = 52; // 1 plain medium bagel, about 105 g
const WHITE_SLICE_G = 12.65; // 1 slice commercial white bread, 25 g (USDA)

const part = (text: string, carbsG: number): PrerunPart => ({ text, carbsG: Math.round(carbsG) });
const plate = (title: string, parts: PrerunPart[]): PrerunPlate => ({ title, parts, carbsG: parts.reduce((s, p) => s + p.carbsG, 0) });
const round5 = (n: number) => Math.round(n / 5) * 5;
const round10 = (n: number) => Math.round(n / 10) * 10;

const US_PLATES = (): PrerunPlate[] => [
  plate('Bagel, banana and honey', [
    part('1 plain bagel, medium (about 105 g)', BAGEL_G),
    part('1 banana', unit('banana')),
    part('1 tablespoon honey', unit('honey')),
  ]),
  plate('Oatmeal and banana', [
    part('1½ cups cooked oatmeal', OATMEAL_CUP_G * 1.5),
    part('1 banana', unit('banana')),
    part('1 tablespoon honey', unit('honey')),
  ]),
  plate('White toast and honey', [
    part('3 slices white toast', WHITE_SLICE_G * 3),
    part('2 tablespoons honey', unit('honey') * 2),
    part('1 banana', unit('banana')),
  ]),
];

const NEPAL_PLATES = (): PrerunPlate[] => [
  plate('Chiura and banana', [
    part('2 handfuls dry chiura (about 60 g)', unit('chiura') * 2),
    part('1 banana', unit('banana')),
    part('1 tablespoon honey', unit('honey')),
  ]),
  plate('Plain rice and potato', [
    part('200 g cooked white rice', unit('rice') * 2),
    part('1 small boiled potato', unit('potato')),
  ]),
  plate('Light daal bhat', [
    part('1 small plate of rice with thin daal', unit('rice-daal')),
    part('1 banana', unit('banana')),
  ]),
];

/** The pre-run plan for a runner of `weightLb` doing a run of `runHours`, with Nepal or US example plates. */
export function prerunPlan(weightLb: number, runHours: number, nepal: boolean): PrerunPlan {
  const kg = lbToKg(weightLb);
  // Up to 90 minutes: 1 to 2 g/kg. Longer: 1.5 to 2.5 g/kg. Both sit inside the 1 to 4 g/kg guideline.
  const gPerKg = runHours <= 1.5 ? { low: 1, high: 2 } : { low: 1.5, high: 2.5 };
  const plates = nepal ? NEPAL_PLATES() : US_PLATES();
  const carbsG = { low: round5(kg * gPerKg.low), high: round5(kg * gPerKg.high) };
  const avgPlate = plates.reduce((sum, x) => sum + x.carbsG, 0) / plates.length;
  const halves = (n: number) => Math.max(0.5, Math.round((n / avgPlate) * 2) / 2);
  return {
    mealHoursBefore: 3,
    gPerKg,
    carbsG,
    fluidMl: { low: round10(kg * 5), high: round10(kg * 7) },
    topUpMinutesBefore: '30 to 45',
    topUpCarbsG: { low: 15, high: 30 },
    plates,
    platesWorth: { low: halves(carbsG.low), high: halves(carbsG.high) },
  };
}

/** Where the ranges come from, printed at the foot of the cheat sheet. */
export const PRERUN_SOURCE_NOTE =
  'Before-the-start amounts follow general sports-nutrition ranges: about 1 to 4 g of carbohydrate per kg of body weight in the 1 to 4 hours before a longer run (this uses the lower and middle part), and about 5 to 7 ml of fluid per kg, sipped slowly from about 4 hours before. Plate amounts are approximate.';
