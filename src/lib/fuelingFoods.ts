/**
 * Foods and drinks for the Fueling page's hour planner, plus the homemade-drink recipe maths.
 *
 * Same columns as the private fueling project's food library (name, serving, carbs, sodium,
 * caffeine, type, source) so a food can move between the two. Values are per serving.
 *
 * Every value here is APPROXIMATE and `check` marks the ones still to be verified (store-bought
 * values come from retailer listings, so the runner should check their own packet; homemade values
 * come from published food-composition tables). A sports dietitian should review this file together
 * with lib/fueling.ts before the page is switched on.
 */

export type FoodType = 'gel' | 'chew' | 'drink' | 'electrolyte' | 'food';
export type FuelLocation = 'us' | 'nepal';

export interface FoodItem {
  id: string;
  name: string;
  serving: string;
  carbsG: number;
  sodiumMg: number;
  caffeineMg: number;
  type: FoodType;
  /** Where the numbers came from. */
  source: string;
  /** Still to verify (a packet, or a composition table, against the value shown). */
  check: boolean;
}

const RETAIL = 'Retailer listing; check your packet';

/** Store-bought products from the owner's own library (US). Values from retailer listings. */
export const STORE_BOUGHT_US: FoodItem[] = [
  { id: 'gu-roctane', name: 'GU Roctane gel', serving: '1 packet (1.1 oz), Blueberry Pomegranate', carbsG: 21, sodiumMg: 125, caffeineMg: 35, type: 'gel', source: `${RETAIL} (sodium 125–180 mg across listings)`, check: true },
  { id: 'pf-30', name: 'Precision Fuel PF 30 Caffeinated gel', serving: '1 gel', carbsG: 30, sodiumMg: 0, caffeineMg: 100, type: 'gel', source: RETAIL, check: true },
  { id: 'pf-90', name: 'Precision Fuel PF 90 gel', serving: '1 pouch (3 × PF 30)', carbsG: 90, sodiumMg: 0, caffeineMg: 0, type: 'gel', source: `${RETAIL}; half a pouch is 0.5`, check: true },
  { id: 'neversecond-c30', name: 'Neversecond C30 energy gel', serving: '1 gel (60 ml)', carbsG: 30, sodiumMg: 200, caffeineMg: 0, type: 'gel', source: RETAIL, check: true },
  { id: 'skratch-chews', name: 'Skratch Labs energy chews', serving: '1 pouch (50 g), Sour Cherry with caffeine', carbsG: 40, sodiumMg: 160, caffeineMg: 50, type: 'chew', source: `${RETAIL} (carbs 36–40 g across listings)`, check: true },
  { id: 'skratch-mix', name: 'Skratch Labs sport hydration mix', serving: '1 scoop (22 g), Cucumber Lime', carbsG: 19, sodiumMg: 400, caffeineMg: 0, type: 'drink', source: RETAIL, check: true },
  { id: 'nuun-sport', name: 'Nuun Sport tablet', serving: '1 tablet in 500 ml', carbsG: 4, sodiumMg: 300, caffeineMg: 0, type: 'drink', source: `${RETAIL} (Canada label 360 mg sodium)`, check: true },
  { id: 'nuun-cup', name: 'Nuun at an aid station', serving: '1 small cup (about 150 ml)', carbsG: 1.2, sodiumMg: 90, caffeineMg: 0, type: 'drink', source: 'Estimate: 0.3 of a Nuun Sport tablet per cup', check: true },
  { id: 'ph-1500', name: 'Precision Hydration PH 1500 tablet', serving: '1 tablet in 500 ml', carbsG: 1.8, sodiumMg: 750, caffeineMg: 0, type: 'drink', source: RETAIL, check: true },
  { id: 'hammer-endurolytes', name: 'Hammer Endurolytes Extreme', serving: '1 capsule', carbsG: 0, sodiumMg: 110, caffeineMg: 0, type: 'electrolyte', source: `${RETAIL} (AU label 120 mg)`, check: true },
];

const USDA = 'USDA FoodData Central (approximate)';

/** Homemade and everyday foods. Approximate values from published food-composition tables. */
export const HOMEMADE_FOODS: FoodItem[] = [
  { id: 'banana', name: 'Banana', serving: '1 medium (about 118 g)', carbsG: 27, sodiumMg: 1, caffeineMg: 0, type: 'food', source: USDA, check: true },
  { id: 'potato', name: 'Boiled potato, no salt added', serving: '1 small (about 150 g)', carbsG: 30, sodiumMg: 8, caffeineMg: 0, type: 'food', source: `${USDA}; about 20 g carbs per 100 g`, check: true },
  { id: 'rice', name: 'Cooked white rice (a rice ball)', serving: '100 g cooked', carbsG: 28, sodiumMg: 1, caffeineMg: 0, type: 'food', source: `${USDA}; about 28 g carbs per 100 g`, check: true },
  { id: 'date', name: 'Medjool date', serving: '1 date (about 24 g)', carbsG: 18, sodiumMg: 0, caffeineMg: 0, type: 'food', source: USDA, check: true },
  { id: 'honey', name: 'Honey', serving: '1 tablespoon (21 g)', carbsG: 17, sodiumMg: 1, caffeineMg: 0, type: 'food', source: USDA, check: true },
  { id: 'sugar', name: 'Table sugar', serving: '1 tablespoon (12.6 g)', carbsG: 12.6, sodiumMg: 0, caffeineMg: 0, type: 'food', source: 'Sucrose is 100% carbohydrate', check: false },
  { id: 'salt-quarter', name: 'Table salt', serving: '1/4 teaspoon (about 1.5 g)', carbsG: 0, sodiumMg: 590, caffeineMg: 0, type: 'electrolyte', source: 'Table salt is 39.3% sodium by weight', check: false },
];

// ─── Homemade drink maths (chemistry, not nutrition advice) ──────────────────

/** Sodium is 39.3% of table salt (NaCl) by weight. */
export const SODIUM_FRACTION_OF_SALT = 0.393;
export const SALT_G_PER_TSP = 6;
export const SUGAR_G_PER_TBSP = 12.6;
/** Honey is about 82% carbohydrate by weight. */
export const HONEY_CARB_FRACTION = 0.82;

export type Sweetener = 'sugar' | 'honey';

export interface HomemadeDrink {
  fluidMl: number;
  sweetener: Sweetener;
  sweetenerG: number;
  carbsG: number;
  saltG: number;
  sodiumMg: number;
  /** Carbohydrate as a percentage of the drink (g per 100 ml). */
  sugarPercent: number;
}

export function homemadeDrink(fluidMl: number, carbsG: number, sodiumMg: number, sweetener: Sweetener): HomemadeDrink {
  const fraction = sweetener === 'honey' ? HONEY_CARB_FRACTION : 1;
  return {
    fluidMl,
    sweetener,
    sweetenerG: carbsG / fraction,
    carbsG,
    saltG: sodiumMg / SODIUM_FRACTION_OF_SALT / 1000,
    sodiumMg,
    sugarPercent: fluidMl > 0 ? (carbsG / fluidMl) * 100 : 0,
  };
}

/** Nearest eighth of a teaspoon, as text ("1/4 tsp", "1/2 tsp", "1 tsp"). */
export function teaspoonLabel(grams: number): string {
  const eighths = Math.max(1, Math.round((grams / SALT_G_PER_TSP) * 8));
  const whole = Math.floor(eighths / 8);
  const rest = eighths % 8;
  const frac = rest === 0 ? '' : rest === 4 ? '1/2' : rest % 2 === 0 ? `${rest / 2}/4` : `${rest}/8`;
  return `${whole > 0 ? whole : ''}${whole > 0 && frac ? ' ' : ''}${frac} tsp`.trim();
}

/** Nearest half tablespoon, as text ("2 tbsp", "1 1/2 tbsp"). */
export function tablespoonLabel(grams: number, gramsPerTbsp: number): string {
  const halves = Math.max(1, Math.round((grams / gramsPerTbsp) * 2));
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  return `${whole > 0 ? whole : ''}${whole > 0 && half ? ' ' : ''}${half ? '1/2' : ''} tbsp`.trim();
}
