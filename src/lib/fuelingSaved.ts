/**
 * The Fueling page remembers what the runner typed and picked, in this browser only, so coming back does
 * not mean starting again. Nothing here is sent anywhere or saved to the account. It is cleared by Start
 * over, by signing out, and when an account is deleted.
 *
 * Whatever is read back is treated as untrusted: every field is checked and anything odd falls back to the
 * default, so a hand-edited or old value can never break the page.
 */

import type { FuelConditions } from './fueling';
import type { FoodItem, Sweetener, Taste } from './fuelingFoods';

const KEY = 'rg-fueling-saved-v1';

export type EatInterval = 15 | 20 | 30;

export interface SavedFueling {
  weight: string;
  hours: string;
  distance: string;
  conditions: FuelConditions;
  /** US only: store-bought products instead of homemade foods. */
  storeRoute: boolean;
  /** Whether a plan had been calculated, so it can be shown again on return. */
  calculated: boolean;
  qty: Record<string, number>;
  drinkCarbs: string;
  sweetener: Sweetener;
  custom: FoodItem[];
  interval: EatInterval;
}

export const DEFAULT_SAVED: SavedFueling = {
  weight: '',
  hours: '',
  distance: '',
  conditions: 'moderate',
  storeRoute: false,
  calculated: false,
  qty: {},
  drinkCarbs: '25',
  sweetener: 'sugar',
  custom: [],
  interval: 30,
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const numberText = (v: unknown, fallback: string, max = 12): string => (typeof v === 'string' && v.length <= max && /^[\d.]*$/.test(v) ? v : fallback);
const finite = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const shortText = (v: unknown, max = 80): string | null => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);

const TASTES: Taste[] = ['sweet', 'mild', 'savory'];

function cleanCustom(v: unknown): FoodItem[] {
  if (!Array.isArray(v)) return [];
  const out: FoodItem[] = [];
  for (const raw of v.slice(0, 20)) {
    if (!isObject(raw)) continue;
    const id = shortText(raw.id);
    const name = shortText(raw.name);
    const serving = shortText(raw.serving) ?? '1 serving';
    const carbsG = finite(raw.carbsG, 0, 1000);
    const sodiumMg = finite(raw.sodiumMg, 0, 20000);
    const taste = TASTES.find((t) => t === raw.taste);
    if (!id || !name || carbsG == null || sodiumMg == null || !taste) continue;
    out.push({ id, name, serving, carbsG, sodiumMg, caffeineMg: 0, type: 'food', taste, source: 'Your own values', check: false });
  }
  return out;
}

function cleanQty(v: unknown): Record<string, number> {
  if (!isObject(v)) return {};
  const out: Record<string, number> = {};
  for (const [id, q] of Object.entries(v).slice(0, 200)) {
    const n = finite(q, 0, 50);
    if (n != null && n > 0 && id.length <= 80) out[id] = n;
  }
  return out;
}

/** The saved state, with defaults for anything missing or invalid. Never throws. */
export function loadSaved(): SavedFueling {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SAVED };
    const p: unknown = JSON.parse(raw);
    if (!isObject(p)) return { ...DEFAULT_SAVED };
    return {
      weight: numberText(p.weight, ''),
      hours: numberText(p.hours, ''),
      distance: numberText(p.distance, ''),
      conditions: (['cool', 'moderate', 'hot'] as const).find((c) => c === p.conditions) ?? DEFAULT_SAVED.conditions,
      storeRoute: p.storeRoute === true,
      calculated: p.calculated === true,
      qty: cleanQty(p.qty),
      drinkCarbs: numberText(p.drinkCarbs, DEFAULT_SAVED.drinkCarbs, 6),
      sweetener: p.sweetener === 'honey' ? 'honey' : 'sugar',
      custom: cleanCustom(p.custom),
      interval: p.interval === 15 || p.interval === 20 ? p.interval : 30,
    };
  } catch {
    return { ...DEFAULT_SAVED };
  }
}

/** Merges `patch` into what is saved. Private windows and blocked storage just forget it. */
export function updateSaved(patch: Partial<SavedFueling>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadSaved(), ...patch }));
  } catch {
    // nothing to do: the page still works, it just will not remember
  }
}

/** Forgets the saved plan on this device. */
export function clearSavedFueling(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to do
  }
}
