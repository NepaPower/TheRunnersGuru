/**
 * Run-day schedule: turns an hourly carb and fluid target into a table of what to eat and drink every
 * N minutes, switching foods and flavours so the same sweet thing does not come round again and again
 * (eating the same sweet gel for hours is a common way to lose your appetite).
 *
 * Pure arithmetic; nothing is stored or sent. Not medical advice: a starting point to try in training.
 */

import type { FoodItem, Taste } from './fuelingFoods';

export interface ScheduleEat {
  item: FoodItem;
  servings: number;
}

export interface ScheduleSlot {
  /** Minutes from the start. */
  minute: number;
  /** Distance covered by then at an even pace, in the entered unit; null if no distance was given. */
  distance: number | null;
  eat: ScheduleEat | null;
  /** Carbs in the food for this slot (grams). */
  foodCarbsG: number;
  /** Fluid to sip over the interval just ended (ml), at the low end of the range. */
  fluidMl: number;
}

export interface ScheduleOptions {
  /** The whole run, in minutes: distances are spread evenly over this. */
  runMinutes: number;
  /** How much of the run to list (a table of hundreds of rows is no use); the pattern simply keeps going. */
  showMinutes: number;
  intervalMin: number;
  /** Carbs per hour that should come from food (the target minus what the drink provides). */
  foodCarbsPerHour: number;
  fluidMlPerHour: number;
  pool: FoodItem[];
  distance: number | null;
}

const SERVING_CHOICES = [0.5, 1, 1.5, 2, 3];
/** Minimum gap between caffeinated items. A conservative default; the runner knows their own tolerance. */
export const CAFFEINE_GAP_MIN = 120;

/**
 * Picks one item per slot, or a drink-only slot, to keep the running total of carbs close to the target:
 * each slot aims at what is still "owed" (target so far minus eaten so far), so a food too big for one
 * slot is eaten every second or third slot instead of overshooting. It also rotates: never the same item
 * twice in a row, a penalty for items used recently, and a penalty for a streak of the same taste (so a
 * run of sweet items is followed by something mild or savory). Caffeinated items are spaced out.
 * Deterministic: the same inputs always give the same table.
 */
export function buildSchedule(o: ScheduleOptions): ScheduleSlot[] {
  const slots: ScheduleSlot[] = [];
  const perSlotCarbs = (o.foodCarbsPerHour * o.intervalMin) / 60;
  const perSlotFluid = (o.fluidMlPerHour * o.intervalMin) / 60;
  const history: ScheduleEat[] = [];
  let eaten = 0;

  for (let i = 1, minute = o.intervalMin; minute < Math.min(o.showMinutes, o.runMinutes); i++, minute += o.intervalMin) {
    const distance = o.distance != null && o.runMinutes > 0 ? (o.distance * minute) / o.runMinutes : null;
    let best: ScheduleEat | null = null;

    if (perSlotCarbs > 0.5 && o.pool.length > 0) {
      const owed = perSlotCarbs * i - eaten; // carbs still to catch up on; negative if ahead
      const den = Math.max(owed, perSlotCarbs, 5);
      let bestScore = Math.max(owed, 0) / den; // eating nothing this slot, the alternative to beat
      const last = history[history.length - 1];
      const rotate = o.pool.length > 1; // with one food there is nothing to rotate to: repeating beats going hungry
      const tasteStreak = streak(history.map((h) => h.item.taste));
      // look back over most of the pool, so every food gets a turn before one comes round again
      const lookBack = Math.max(1, Math.min(o.pool.length - 1, 5));
      const recentItems = history.slice(-lookBack);
      // caffeine is spaced out: none if any of the last two hours' items had some
      const caffeineSlots = Math.ceil(CAFFEINE_GAP_MIN / o.intervalMin);
      const recentCaffeine = history.slice(-caffeineSlots).some((h) => h.item.caffeineMg > 0);
      for (const item of o.pool) {
        if (item.carbsG <= 0) continue;
        if (item.caffeineMg > 0 && recentCaffeine) continue;
        for (const servings of SERVING_CHOICES) {
          const carbs = item.carbsG * servings;
          let score = Math.abs(carbs - owed) / den;
          if (servings % 1 !== 0) score += 0.15; // prefer whole servings
          if (rotate && last && last.item.id === item.id) score += 3; // never the same twice running
          const recent = recentItems.filter((h) => h.item.id === item.id).length;
          if (rotate) {
            score += recent * 0.4;
            if (last && last.item.taste === item.taste) score += 0.5 * tasteStreak.count; // flavour fatigue
            else if (last) score -= 0.2; // reward a change of taste
          }
          if (score < bestScore) {
            bestScore = score;
            best = { item, servings };
          }
        }
      }
    }

    if (best) {
      history.push(best);
      eaten += best.item.carbsG * best.servings;
    }
    slots.push({
      minute,
      distance,
      eat: best,
      foodCarbsG: best ? best.item.carbsG * best.servings : 0,
      fluidMl: perSlotFluid,
    });
  }
  return slots;
}

/** Items that make sense to eat on the move: gels, chews and real food, not drink mixes, salts or plain sugar. */
const NOT_EATEN = new Set(['sugar', 'salt-quarter', 'salt-pinch']);
export function eatablePool(items: FoodItem[]): FoodItem[] {
  return items.filter((i) => (i.type === 'gel' || i.type === 'chew' || i.type === 'food') && i.carbsG >= 5 && !NOT_EATEN.has(i.id));
}

/** How many of the most recent entries share the latest taste. */
function streak(tastes: Taste[]): { count: number } {
  let count = 0;
  for (let i = tastes.length - 1; i >= 0 && tastes[i] === tastes[tastes.length - 1]; i--) count++;
  return { count };
}

/** "1:30" from minutes. */
export function clock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes - h * 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}

/**
 * Parses a time typed as hours ("6", "6.5") or hours and minutes ("6:30"). Returns NaN if it is neither.
 */
export function parseHours(text: string): number {
  const t = text.trim();
  if (t === '') return NaN;
  if (t.includes(':')) {
    const [h, m = '0'] = t.split(':');
    const hours = Number(h);
    const minutes = Number(m);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes >= 60) return NaN;
    return hours + minutes / 60;
  }
  return Number(t);
}
