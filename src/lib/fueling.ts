/**
 * Quick fueling plan: estimated hourly carbs, fluid and sodium from body weight, time on feet and
 * conditions, for when nothing has been measured. Runs entirely in the browser; nothing is sent
 * or stored.
 *
 * A faithful port of core/estimate.py from the private biometric project (the Python engine is the
 * source of truth), including its settings (EstimateConfig and the engine's carb and fluid limits).
 * Those numbers are starting settings (the owner launched them without a separate dietitian review, on
 * 2026-12-19, with the page saying so), so keep this file and that project in step and do not change a
 * value here on its own.
 *
 * Design rules carried over: every result is an ESTIMATE; conditions choose a fixed band; fluid stays
 * inside the researched range and under the engine's gut-tolerance cap; sodium follows fluid at the
 * condition's concentration; carbs use the engine's baseline and ceiling.
 */

export type FuelConditions = 'cool' | 'moderate' | 'hot';
export const FUEL_CONDITIONS: FuelConditions[] = ['cool', 'moderate', 'hot'];

export interface FuelRange {
  low: number;
  high: number;
}

export interface FuelingPlan {
  weightLb: number;
  hours: number;
  conditions: FuelConditions;
  carbsGHr: FuelRange;
  /** Where to start within the carb range. */
  carbsStartGHr: number;
  /** Start at the low end: over-drinking is the bigger risk. */
  fluidMlHr: FuelRange;
  sodiumMgHr: FuelRange;
  totals: {
    carbsG: FuelRange;
    carbKcal: FuelRange;
    gels: FuelRange;
    fluidMl: FuelRange;
    sodiumMg: FuelRange;
  };
}

export type FuelingResult = { ok: true; plan: FuelingPlan } | { ok: false; error: string };

// ─── Settings (mirror core/config.py: EstimateConfig + EngineConfig) ─────────

interface ConditionBand {
  fluidLowMlHr: number; // for a runner at the reference weight
  fluidHighMlHr: number;
  sodiumMgPerL: number; // sodium per litre of fluid drunk
}

const BANDS: Record<FuelConditions, ConditionBand> = {
  cool: { fluidLowMlHr: 450, fluidHighMlHr: 550, sodiumMgPerL: 600 }, // below 60 F
  moderate: { fluidLowMlHr: 550, fluidHighMlHr: 700, sodiumMgPerL: 700 }, // 60-75 F
  hot: { fluidLowMlHr: 650, fluidHighMlHr: 800, sodiumMgPerL: 900 }, // above 75 F
};

/** Sodium concentration the plan aims for, per condition (mg per litre of fluid). From the same bands as the engine. */
export const SODIUM_MG_PER_L: Record<FuelConditions, number> = {
  cool: BANDS.cool.sodiumMgPerL,
  moderate: BANDS.moderate.sodiumMgPerL,
  hot: BANDS.hot.sodiumMgPerL,
};

const CFG = {
  referenceWeightLb: 160,
  weightFactorMin: 0.85,
  weightFactorMax: 1.15,
  fluidMinMlHr: 470, // about 16 fl oz
  fluidMaxMlHr: 800, // about 27 fl oz
  sodiumMinMgHr: 300,
  sodiumMaxMgHr: 800,
  carbsLowGHr: 60,
  kcalPerGCarb: 4,
  gelCarbsG: 25, // one gel, for the "about N gels" total
  // engine limits shared with the full analysis
  baselineCarbsGHr: 70,
  carbCeilingGHr: 90,
  fluidCeilingMlHr: 1000,
};

/** Accepted inputs. */
export const FUELING_LIMITS = { minWeightLb: 80, maxWeightLb: 400, minHours: 1, maxHours: 150 };

export const ML_PER_US_FL_OZ = 29.5735;

// ─── Units (display only: the engine always works in pounds, ml, mg and g) ───

export type UnitSystem = 'us' | 'metric';

export const LB_PER_KG = 2.2046226218;
export const kgToLb = (kg: number) => kg * LB_PER_KG;
export const lbToKg = (lb: number) => lb / LB_PER_KG;

/** The 80 lb and 400 lb limits in kg, rounded inward so a value inside them is always accepted. */
export const FUELING_LIMITS_KG = { minKg: 36.3, maxKg: 181.4 };

// ─── Python-compatible rounding ──────────────────────────────────────────────

/**
 * Python's round(): half to even, decided on the exact binary value. JavaScript's Math.round and
 * toFixed round halves up, which would differ from the Python engine on exact ties (for example
 * 191.25 to one decimal is 191.2 in Python). toFixed(60) gives the exact decimal expansion of the
 * double (it has at most ~40 fractional digits at these magnitudes), so ties can be detected exactly.
 */
function pyRound(x: number, digits = 0): number {
  const negative = x < 0;
  const [intPart, fracPart] = Math.abs(x).toFixed(60).split('.');
  let scaled = Number(intPart + fracPart.slice(0, digits));
  const next = fracPart.charAt(digits);
  const rest = fracPart.slice(digits + 1);
  const hasRest = /[1-9]/.test(rest);
  if (next > '5' || (next === '5' && hasRest) || (next === '5' && !hasRest && scaled % 2 === 1)) scaled += 1;
  const out = scaled / 10 ** digits;
  return negative ? -out : out;
}

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

// ─── The estimate ────────────────────────────────────────────────────────────

const g = (n: number) => String(Number(n.toPrecision(12))); // like Python's {:g} for these values

function checkRange(name: string, value: number, low: number, high: number): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return `${name} must be a number.`;
  if (value < low || value > high) return `${name} must be between ${g(low)} and ${g(high)}.`;
  return null;
}

export function estimateFuelingPlan(weightLb: number, hours: number, conditions: FuelConditions): FuelingResult {
  const problem =
    checkRange('Body weight (lb)', weightLb, FUELING_LIMITS.minWeightLb, FUELING_LIMITS.maxWeightLb) ??
    checkRange('Time on feet (hours)', hours, FUELING_LIMITS.minHours, FUELING_LIMITS.maxHours);
  if (problem) return { ok: false, error: problem };
  if (!FUEL_CONDITIONS.includes(conditions)) {
    return { ok: false, error: `Conditions must be one of ${FUEL_CONDITIONS.join(', ')}.` };
  }

  const band = BANDS[conditions];
  const factor = clamp(weightLb / CFG.referenceWeightLb, CFG.weightFactorMin, CFG.weightFactorMax);
  const fluidCap = Math.min(CFG.fluidMaxMlHr, CFG.fluidCeilingMlHr);
  const fluidFloor = Math.min(CFG.fluidMinMlHr, fluidCap);

  const fluid = (bandMl: number) => pyRound(clamp(bandMl * factor, fluidFloor, fluidCap));
  const sodium = (fluidMl: number) =>
    pyRound(clamp((fluidMl * band.sodiumMgPerL) / 1000, CFG.sodiumMinMgHr, CFG.sodiumMaxMgHr));

  const fluidHr: FuelRange = { low: fluid(band.fluidLowMlHr), high: fluid(band.fluidHighMlHr) };
  const sodiumHr: FuelRange = { low: sodium(fluidHr.low), high: sodium(fluidHr.high) };
  const carbsHigh = CFG.carbCeilingGHr;
  const carbsHr: FuelRange = { low: Math.min(CFG.carbsLowGHr, carbsHigh), high: carbsHigh };

  const total = (rate: FuelRange): FuelRange => ({ low: pyRound(rate.low * hours, 1), high: pyRound(rate.high * hours, 1) });
  const carbs = total(carbsHr);

  return {
    ok: true,
    plan: {
      weightLb,
      hours,
      conditions,
      carbsGHr: carbsHr,
      carbsStartGHr: Math.min(CFG.baselineCarbsGHr, carbsHigh),
      fluidMlHr: fluidHr,
      sodiumMgHr: sodiumHr,
      totals: {
        carbsG: carbs,
        carbKcal: { low: pyRound(carbs.low * CFG.kcalPerGCarb), high: pyRound(carbs.high * CFG.kcalPerGCarb) },
        gels: { low: pyRound(carbs.low / CFG.gelCarbsG), high: pyRound(carbs.high / CFG.gelCarbsG) },
        fluidMl: total(fluidHr),
        sodiumMg: total(sodiumHr),
      },
    },
  };
}

/** Gel size used for the "about N gels" total, for display. */
export const GEL_CARBS_G = CFG.gelCarbsG;
