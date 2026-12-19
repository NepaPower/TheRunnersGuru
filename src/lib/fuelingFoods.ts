/**
 * Foods and drinks for the Fueling page's hour planner, plus the homemade-drink recipe maths.
 *
 * Same columns as the private fueling project's food library (name, serving, carbs, sodium,
 * caffeine, type, source) so a food can move between the two. Values are per serving.
 *
 * Every value here is APPROXIMATE and `check` marks the ones still to be verified (store-bought
 * values come from retailer listings, so the runner should check their own packet; homemade values
 * come from published food-composition tables). The owner chose to launch without a separate dietitian
 * review (2026-12-19), so every value is tagged "check" or "general info" until it is confirmed against a label.
 */

export type FoodType = 'gel' | 'chew' | 'drink' | 'electrolyte' | 'food';
export type FuelLocation = 'us' | 'nepal';
/** How a food tastes, used to avoid flavour fatigue: too many sweet items in a row wears on the appetite. */
export type Taste = 'sweet' | 'mild' | 'savory';

export interface FoodItem {
  id: string;
  name: string;
  serving: string;
  carbsG: number;
  sodiumMg: number;
  caffeineMg: number;
  type: FoodType;
  taste: Taste;
  /** Where the numbers came from. */
  source: string;
  /** Still to verify (a packet, or a composition table, against the value shown). */
  check: boolean;
  /** Typical values for this kind of food, used because no pack label could be found. Replace with a label's numbers. */
  general?: boolean;
  /** False when no sodium figure is known (shown as "sodium not listed", counted as 0). */
  sodiumKnown?: boolean;
}

const RETAIL = 'Retailer listing; check your packet';

/** Store-bought products from the owner's own library (US). Values from retailer listings. */
export const STORE_BOUGHT_US: FoodItem[] = [
  { id: 'gu-roctane', name: 'GU Roctane gel', serving: '1 packet (1.1 oz), Blueberry Pomegranate', carbsG: 21, sodiumMg: 125, caffeineMg: 35, type: 'gel', taste: 'sweet', source: `${RETAIL} (sodium 125–180 mg across listings)`, check: true },
  { id: 'pf-30', name: 'Precision Fuel PF 30 Caffeinated gel', serving: '1 gel', carbsG: 30, sodiumMg: 0, caffeineMg: 100, type: 'gel', taste: 'mild', source: RETAIL, check: true },
  { id: 'pf-90', name: 'Precision Fuel PF 90 gel', serving: '1 pouch (3 × PF 30)', carbsG: 90, sodiumMg: 0, caffeineMg: 0, type: 'gel', taste: 'mild', source: `${RETAIL}; half a pouch is 0.5`, check: true },
  { id: 'neversecond-c30', name: 'Neversecond C30 energy gel', serving: '1 gel (60 ml)', carbsG: 30, sodiumMg: 200, caffeineMg: 0, type: 'gel', taste: 'sweet', source: RETAIL, check: true },
  { id: 'skratch-chews', name: 'Skratch Labs energy chews', serving: '1 pouch (50 g), Sour Cherry with caffeine', carbsG: 40, sodiumMg: 160, caffeineMg: 50, type: 'chew', taste: 'sweet', source: `${RETAIL} (carbs 36–40 g across listings)`, check: true },
  { id: 'skratch-mix', name: 'Skratch Labs sport hydration mix', serving: '1 scoop (22 g), Cucumber Lime', carbsG: 19, sodiumMg: 400, caffeineMg: 0, type: 'drink', taste: 'sweet', source: RETAIL, check: true },
  { id: 'nuun-sport', name: 'Nuun Sport tablet', serving: '1 tablet in 500 ml', carbsG: 4, sodiumMg: 300, caffeineMg: 0, type: 'drink', taste: 'mild', source: `${RETAIL} (Canada label 360 mg sodium)`, check: true },
  { id: 'nuun-cup', name: 'Nuun at an aid station', serving: '1 small cup (about 150 ml)', carbsG: 1.2, sodiumMg: 90, caffeineMg: 0, type: 'drink', taste: 'mild', source: 'Estimate: 0.3 of a Nuun Sport tablet per cup', check: true },
  { id: 'ph-1500', name: 'Precision Hydration PH 1500 tablet', serving: '1 tablet in 500 ml', carbsG: 1.8, sodiumMg: 750, caffeineMg: 0, type: 'drink', taste: 'mild', source: RETAIL, check: true },
  { id: 'hammer-endurolytes', name: 'Hammer Endurolytes Extreme', serving: '1 capsule', carbsG: 0, sodiumMg: 110, caffeineMg: 0, type: 'electrolyte', taste: 'mild', source: `${RETAIL} (AU label 120 mg)`, check: true },
];

const USDA = 'USDA FoodData Central (approximate)';

/** Homemade and everyday foods. Approximate values from published food-composition tables. */
export const HOMEMADE_FOODS: FoodItem[] = [
  { id: 'banana', name: 'Banana', serving: '1 medium (about 118 g)', carbsG: 27, sodiumMg: 1, caffeineMg: 0, type: 'food', taste: 'sweet', source: USDA, check: true },
  { id: 'potato', name: 'Potato, boiled or baked, no salt added', serving: '1 small (about 150 g)', carbsG: 30, sodiumMg: 8, caffeineMg: 0, type: 'food', taste: 'savory', source: `${USDA}; about 20 g carbs per 100 g`, check: true },
  { id: 'rice', name: 'Cooked white rice (a rice ball)', serving: '100 g cooked', carbsG: 28, sodiumMg: 1, caffeineMg: 0, type: 'food', taste: 'mild', source: `${USDA}; about 28 g carbs per 100 g`, check: true },
  { id: 'date', name: 'Medjool date', serving: '1 date (about 24 g)', carbsG: 18, sodiumMg: 0, caffeineMg: 0, type: 'food', taste: 'sweet', source: USDA, check: true },
  { id: 'honey', name: 'Honey', serving: '1 tablespoon (21 g)', carbsG: 17, sodiumMg: 1, caffeineMg: 0, type: 'food', taste: 'sweet', source: USDA, check: true },
  { id: 'sugar', name: 'Table sugar', serving: '1 tablespoon (12.6 g)', carbsG: 12.6, sodiumMg: 0, caffeineMg: 0, type: 'food', taste: 'sweet', source: 'Sucrose is 100% carbohydrate', check: false },
  { id: 'salt-quarter', name: 'Table salt', serving: '1/4 teaspoon (about 1.5 g)', carbsG: 0, sodiumMg: 590, caffeineMg: 0, type: 'electrolyte', taste: 'mild', source: 'Table salt is 39.3% sodium by weight', check: false },
  { id: 'pickle-juice', name: 'Pickle juice (dill brine, not sweet)', serving: '2 tablespoons (1 fl oz, 30 ml)', carbsG: 0.3, sodiumMg: 260, caffeineMg: 0, type: 'electrolyte', taste: 'savory', source: 'Mt. Olive dill pickle juice label: about 260 mg sodium per fl oz. Other brands range from about 45 to 190 mg per fl oz, so check your jar label', check: true },
  { id: 'salt-pinch', name: 'A pinch of salt', serving: '1 pinch (1/16 teaspoon, about 0.4 g)', carbsG: 0, sodiumMg: 147, caffeineMg: 0, type: 'electrolyte', taste: 'mild', source: 'Table salt is 39.3% sodium by weight; a pinch taken as 1/16 teaspoon', check: false },
];

const NEPAL_NOTE = 'General info: typical values for this kind of food, because the pack label was not available. Replace with your pack\'s numbers.';

/** Foods Nepali runners named. Shown for Nepal only. Where a pack label could not be found, the row holds
 * typical values for the kind of food and is marked "general info"; update it when a label turns up. */
export const NEPAL_FOODS: FoodItem[] = [
  { id: 'chiura', name: 'Chiura (beaten rice), dry', serving: '1 handful (about 30 g)', carbsG: 23, sodiumMg: 10, caffeineMg: 0, type: 'food', taste: 'mild', source: 'About 77 g carbs per 100 g dry flattened rice (Indian Food Composition Tables, as cited); sodium varies by source, low for plain', check: true },
  { id: 'rice-daal', name: 'Rice and daal', serving: '1 small plate (150 g cooked rice, half a cup of daal)', carbsG: 50, sodiumMg: 350, caffeineMg: 0, type: 'food', taste: 'savory', source: 'Estimate from cooked rice (about 28 g carbs per 100 g) and lentils (about 20 g per 100 g, thinner as daal); homemade varies a lot', check: true },
  { id: 'dal-moth', name: 'Dal moth', serving: '30 g', carbsG: 14, sodiumMg: 255, caffeineMg: 0, type: 'food', taste: 'savory', source: 'About 48 g carbs and 850 mg sodium per 100 g (third-party nutrition database); fried, so about 22 g fat per 100 g', check: true },
  { id: 'wai-wai', name: 'Wai Wai noodles, eaten dry', serving: '1 pack (75 g)', carbsG: 44, sodiumMg: 900, caffeineMg: 0, type: 'food', taste: 'savory', source: 'About 59 g carbs per 100 g (retailer listing) and about 900 mg sodium per 75 g pack (database); no Nepal label found, varies by flavour', check: true },
  { id: 'biscuit-general', name: 'Biscuits (general info)', serving: '2 medium biscuits (about 35 g)', carbsG: 19, sodiumMg: 0, caffeineMg: 0, type: 'food', taste: 'mild', source: `${NEPAL_NOTE} About 8 to 11 g carbs per medium biscuit (15 to 20 g), roughly 440 kcal per 100 g. Covers Nebico, Pashupati, Kwality, Dhankute coconut and Arksh Dami biscuits.`, check: true, general: true, sodiumKnown: false },
  { id: 'bar-general', name: 'Energy or snack bar (general info)', serving: '1 bar (about 35 to 40 g)', carbsG: 22, sodiumMg: 0, caffeineMg: 0, type: 'food', taste: 'sweet', source: `${NEPAL_NOTE} Comparable nut, seed and fruit bars list about 20 to 28 g carbs per 35 to 40 g bar. Covers SnackOn, Khajurico, Yoga Bar and similar.`, check: true, general: true, sodiumKnown: false },
];

/** One glass of an everyday drink, in millilitres. */
export const GLASS_ML = 250;
const LABEL_SCALED = 'Label per 12 fl oz (355 ml) scaled to a 250 ml glass; check your bottle';

/**
 * Everyday drinks people already have at home or at an aid station, per 250 ml glass. Used as a base
 * for a quick homemade electrolyte drink: add a pinch or two of salt. Soft-drink values are US
 * labels scaled to a glass (other countries differ, so check the bottle). Approximate.
 */
export const EVERYDAY_DRINKS: FoodItem[] = [
  { id: 'orange-juice', name: 'Orange juice', serving: '1 glass (250 ml)', carbsG: 27, sodiumMg: 2, caffeineMg: 0, type: 'drink', taste: 'sweet', source: `${USDA}; about 10.4 g carbs per 100 g`, check: true },
  { id: 'frooti', name: 'Frooti (mango drink)', serving: '1 glass (250 ml)', carbsG: 40.5, sodiumMg: 52, caffeineMg: 0, type: 'drink', taste: 'sweet', source: 'Label values listed by retailers and Open Food Facts: about 16.2 g carbs and 21 mg sodium per 100 ml; check your pack', check: true },
  { id: 'coconut-water', name: 'Coconut water (plain)', serving: '1 glass (250 ml)', carbsG: 9, sodiumMg: 263, caffeineMg: 0, type: 'drink', taste: 'mild', source: `${USDA}; naturally contains sodium`, check: true },
  { id: 'coke', name: 'Coca-Cola', serving: '1 glass (250 ml)', carbsG: 27.5, sodiumMg: 32, caffeineMg: 24, type: 'drink', taste: 'sweet', source: LABEL_SCALED, check: true },
  { id: 'sprite', name: 'Sprite', serving: '1 glass (250 ml)', carbsG: 26.8, sodiumMg: 39, caffeineMg: 0, type: 'drink', taste: 'sweet', source: LABEL_SCALED, check: true },
  { id: 'fanta', name: 'Fanta Orange', serving: '1 glass (250 ml)', carbsG: 31, sodiumMg: 39, caffeineMg: 0, type: 'drink', taste: 'sweet', source: LABEL_SCALED, check: true },
  { id: 'ginger-ale', name: 'Ginger ale', serving: '1 glass (250 ml)', carbsG: 24.6, sodiumMg: 35, caffeineMg: 0, type: 'drink', taste: 'sweet', source: LABEL_SCALED, check: true },
  { id: 'mountain-dew', name: 'Mountain Dew', serving: '1 glass (250 ml)', carbsG: 32.4, sodiumMg: 42, caffeineMg: 38, type: 'drink', taste: 'sweet', source: LABEL_SCALED, check: true },
];

// ─── Homemade drink maths (chemistry, not nutrition advice) ──────────────────

/** Sodium is 39.3% of table salt (NaCl) by weight. */
export const SODIUM_FRACTION_OF_SALT = 0.393;
export const SALT_G_PER_TSP = 6;
export const SUGAR_G_PER_TBSP = 12.6;
/** Honey is about 82% carbohydrate by weight. */
export const HONEY_CARB_FRACTION = 0.82;
/** Dill pickle brine, about 8.8 mg sodium per ml (260 mg per fl oz, a strong jar brine). Brands vary widely: check the jar. */
export const PICKLE_JUICE_MG_PER_ML = 8.8;
/** A pinch of salt, taken as 1/16 teaspoon. */
export const PINCH_G = SALT_G_PER_TSP / 16;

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

/** Salt to add to a glass so its sodium reaches `targetMg`, in grams (0 if it is already there). */
export function saltToAddG(baseSodiumMg: number, targetMg: number): number {
  return Math.max(0, targetMg - baseSodiumMg) / SODIUM_FRACTION_OF_SALT / 1000;
}

/** Nearest half pinch, as text ("1/2 pinch", "1 pinch", "1 1/2 pinches"). */
export function pinchLabel(grams: number): string {
  const halves = Math.max(1, Math.round((grams / PINCH_G) * 2));
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  if (whole === 0) return '1/2 pinch';
  return `${whole}${half ? ' 1/2' : ''} ${whole === 1 && !half ? 'pinch' : 'pinches'}`;
}

/** Pickle juice to add so a glass reaches its sodium target, as tablespoons to the nearest half ("1 1/2 tbsp"). */
export function pickleJuiceLabel(extraSodiumMg: number): string {
  const ml = extraSodiumMg / PICKLE_JUICE_MG_PER_ML;
  const halves = Math.max(1, Math.round(ml / 7.5)); // half tablespoons (15 ml per tablespoon)
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1;
  return `${whole > 0 ? whole : ''}${whole > 0 && half ? ' ' : ''}${half ? '1/2' : ''} tbsp`.trim();
}
