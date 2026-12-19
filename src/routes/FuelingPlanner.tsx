import { useState } from 'react';
import { Button } from '../components/ui/Button';
import { Field, Input } from '../components/ui/Form';
import { ML_PER_US_FL_OZ, SODIUM_MG_PER_L, type FuelingPlan, type FuelRange, type UnitSystem } from '../lib/fueling';
import {
  EVERYDAY_DRINKS,
  GLASS_ML,
  HOMEMADE_FOODS,
  NEPAL_FOODS,
  STORE_BOUGHT_US,
  SUGAR_G_PER_TBSP,
  HONEY_CARB_FRACTION,
  homemadeDrink,
  pickleJuiceLabel,
  pinchLabel,
  saltToAddG,
  tablespoonLabel,
  teaspoonLabel,
  type FoodItem,
  type FuelLocation,
  type Sweetener,
  type Taste,
} from '../lib/fuelingFoods';
import { eatablePool } from '../lib/fuelingSchedule';
import { FuelingScheduleTable } from './FuelingScheduleTable';

const LOCATION_KEY = 'rg-fueling-location';

function savedLocation(): FuelLocation {
  try {
    return localStorage.getItem(LOCATION_KEY) === 'nepal' ? 'nepal' : 'us';
  } catch {
    return 'us';
  }
}

const trim = (n: number) => String(Number(n.toFixed(1)));
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** A bar from zero with the target range shaded and a marker where this hour lands. */
function Meter({ value, range }: { value: number; range: FuelRange }) {
  const max = Math.max(range.high * 1.3, value * 1.05, 1);
  return (
    <div className="rg-fl-meter" aria-hidden="true">
      <div className="rg-fl-meter-band" style={{ left: `${(range.low / max) * 100}%`, width: `${((range.high - range.low) / max) * 100}%` }} />
      <div className="rg-fl-meter-mark" style={{ left: `${clamp((value / max) * 100, 0, 100)}%` }} />
    </div>
  );
}

const verdict = (value: number, range: FuelRange) => (value < range.low ? 'below the range' : value > range.high ? 'above the range' : 'in the range');

/** Hour planner: pick where you run and how you will fuel, build one hour from foods and drinks,
 * and see it against the targets. Store-bought values come from the owner's library (US only);
 * homemade values come from composition tables. All approximate; see lib/fuelingFoods.ts. */
export function FuelingPlanner({ plan, system, distanceMi }: { plan: FuelingPlan; system: UnitSystem; distanceMi: number | null }) {
  const [location, setLocation] = useState<FuelLocation>(savedLocation);
  const [storeRoute, setStoreRoute] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [drinkCarbs, setDrinkCarbs] = useState('25');
  const [sweetener, setSweetener] = useState<Sweetener>('sugar');
  const [custom, setCustom] = useState<FoodItem[]>([]);
  const [form, setForm] = useState<{ name: string; serving: string; carbs: string; sodium: string; taste: Taste }>({ name: '', serving: '', carbs: '', sodium: '', taste: 'mild' });

  const nepal = location === 'nepal';
  const store = storeRoute && !nepal; // store-bought products are US only
  const items = [...(store ? STORE_BOUGHT_US : [...HOMEMADE_FOODS, ...(nepal ? NEPAL_FOODS : []), ...EVERYDAY_DRINKS]), ...custom];
  const glassTargetMg = (SODIUM_MG_PER_L[plan.conditions] * GLASS_ML) / 1000; // sodium a glass should carry

  const fluidMl = plan.fluidMlHr.low; // start at the low end
  const drinkCarbsG = clamp(Number(drinkCarbs) || 0, 0, 200);
  const drink = store ? null : homemadeDrink(fluidMl, drinkCarbsG, plan.sodiumMgHr.low, sweetener);

  const chosen = items.map((item) => ({ item, q: qty[item.id] ?? 0 })).filter((x) => x.q > 0);
  const carbs = (drink?.carbsG ?? 0) + chosen.reduce((s, x) => s + x.q * x.item.carbsG, 0);
  const sodium = (drink?.sodiumMg ?? 0) + chosen.reduce((s, x) => s + x.q * x.item.sodiumMg, 0);
  const caffeine = chosen.reduce((s, x) => s + x.q * x.item.caffeineMg, 0);

  const fluidText = system === 'metric' ? `${Math.round(fluidMl)} ml` : `${(fluidMl / ML_PER_US_FL_OZ).toFixed(0)} oz (${Math.round(fluidMl)} ml)`;

  function changeLocation(next: FuelLocation) {
    setLocation(next);
    try {
      localStorage.setItem(LOCATION_KEY, next);
    } catch {
      // private windows and blocked storage just forget the choice
    }
  }
  const step = (id: string, delta: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.round(((q[id] ?? 0) + delta) * 2) / 2) }));

  function addCustom() {
    const carbsG = Number(form.carbs);
    const sodiumMg = Number(form.sodium || 0);
    if (!form.name.trim() || !Number.isFinite(carbsG) || carbsG < 0 || !Number.isFinite(sodiumMg) || sodiumMg < 0) return;
    const id = `custom-${custom.length + 1}-${Date.now()}`;
    setCustom((c) => [...c, { id, name: form.name.trim(), serving: form.serving.trim() || '1 serving', carbsG, sodiumMg, caffeineMg: 0, type: 'food', taste: form.taste, source: 'Your own values', check: false }]);
    setQty((q) => ({ ...q, [id]: 1 }));
    setForm({ name: '', serving: '', carbs: '', sodium: '', taste: 'mild' });
  }

  return (
    <div className="rg-card rg-fl-planner">
      <h3 className="rg-fl-planner-title">Turn it into food and drink</h3>
      <p className="rg-fl-note" style={{ marginTop: 0 }}>
        Build one hour from foods and drinks, and see it against your targets. Fluid: start at {fluidText} an hour.
      </p>

      <div className="rg-fl-planner-controls">
        <div className="rg-fl-pc">
          <span className="rg-fl-label">Where you will run</span>
          <div className="seg" style={{ display: 'inline-flex' }} role="radiogroup" aria-label="Where you will run">
            {(['us', 'nepal'] as FuelLocation[]).map((l) => (
              <label key={l} className="seg-opt">
                <input type="radio" name="fuel-location" checked={location === l} onChange={() => changeLocation(l)} />
                {l === 'us' ? 'United States' : 'Nepal'}
              </label>
            ))}
          </div>
        </div>
        {!nepal && (
          <div className="rg-fl-pc">
            <span className="rg-fl-label">How you will fuel</span>
            <div className="seg" style={{ display: 'inline-flex' }} role="radiogroup" aria-label="How you will fuel">
              <label className="seg-opt">
                <input type="radio" name="fuel-route" checked={!storeRoute} onChange={() => setStoreRoute(false)} />
                Homemade
              </label>
              <label className="seg-opt">
                <input type="radio" name="fuel-route" checked={storeRoute} onChange={() => setStoreRoute(true)} />
                Store-bought
              </label>
            </div>
          </div>
        )}
      </div>

      {nepal && (
        <p className="rg-fl-note">
          Gels are not covered for Nepal, so build your hour from homemade and local foods. Items tagged "general info" use typical values because we
          could not find the pack label yet. Use Add your own food below to enter the numbers from your pack, and we will update the list when we
          have the labels.
        </p>
      )}

      {drink && (
        <div className="rg-fl-drink">
          <div className="rg-fl-label">Homemade drink, one hour</div>
          <div className="rg-fl-drink-row">
            <Field label="Carbs from the drink (g)">
              <Input type="text" inputMode="decimal" value={drinkCarbs} onChange={(e) => setDrinkCarbs(e.target.value.replace(/[^\d.]/g, ''))} />
            </Field>
            <Field label="Sweetener">
              <div className="seg" style={{ display: 'inline-flex' }} role="radiogroup" aria-label="Sweetener">
                {(['sugar', 'honey'] as Sweetener[]).map((s) => (
                  <label key={s} className="seg-opt">
                    <input type="radio" name="fuel-sweetener" checked={sweetener === s} onChange={() => setSweetener(s)} />
                    {s === 'sugar' ? 'Sugar' : 'Honey'}
                  </label>
                ))}
              </div>
            </Field>
          </div>
          <div className="rg-fl-recipe">
            <strong>{fluidText} of water</strong>
            <span>
              + {trim(drink.sweetenerG)} g {drink.sweetener} (about{' '}
              {tablespoonLabel(drink.sweetenerG, drink.sweetener === 'honey' ? 21 : SUGAR_G_PER_TBSP)})
            </span>
            <span>
              + {trim(drink.saltG)} g salt (about {teaspoonLabel(drink.saltG)})
            </span>
            <span className="rg-fl-note">Squeeze of lemon to taste. That is {trim(drink.carbsG)} g carbs and {Math.round(drink.sodiumMg)} mg sodium.</span>
          </div>
          {drink.sugarPercent > 8 && (
            <div className="rg-fl-warn">
              About {trim(drink.sugarPercent)}% sugar. Many runners find a drink above 6–8% hard on the stomach, so consider moving some carbs to food.
            </div>
          )}
        </div>
      )}

      {!store && (
        <div className="rg-fl-everyday">
          <div className="rg-fl-label">Or use a drink you already have</div>
          <p className="rg-fl-note" style={{ margin: '4px 0 8px' }}>
            A glass ({GLASS_ML} ml) needs about {Math.round(glassTargetMg)} mg of sodium for {plan.conditions} conditions. Add a pinch or two of salt, or some
            pickle juice, to bring each one up to it.
          </p>
          <ul className="rg-fl-everyday-list">
            {EVERYDAY_DRINKS.map((d) => {
              const sugarPct = (d.carbsG / GLASS_ML) * 100;
              const needMg = Math.max(0, glassTargetMg - d.sodiumMg);
              return (
                <li key={d.id}>
                  <div>
                    <strong>{d.name}</strong>
                    <span className="rg-fl-item-meta">
                      {' '}
                      {trim(d.carbsG)} g carbs · <span className={sugarPct > 8 ? 'rg-fl-strong' : ''}>{trim(sugarPct)}% sugar</span> · {d.sodiumMg} mg sodium
                    </span>
                  </div>
                  <div className="rg-fl-everyday-add">
                    {needMg < 15 ? (
                      'Salty enough already'
                    ) : (
                      <>
                        Add {pinchLabel(saltToAddG(d.sodiumMg, glassTargetMg))} of salt, or about {pickleJuiceLabel(needMg)} pickle juice
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="rg-fl-note" style={{ marginTop: 8 }}>
            A pinch is about 1/16 teaspoon (0.4 g). Pickle juice varies a lot by brand, so check the sodium on your jar. Drinks above about 8% sugar are
            strong, and many runners dilute them with water.
          </p>
        </div>
      )}

      <div className="rg-fl-label" style={{ marginTop: 16 }}>
        {store ? 'Store-bought, per hour' : 'Foods and drinks, per hour'}
      </div>
      <ul className="rg-fl-items">
        {items.map((item) => {
          const q = qty[item.id] ?? 0;
          return (
            <li key={item.id} className={`rg-fl-item${q > 0 ? ' is-on' : ''}`}>
              <div className="rg-fl-item-main">
                <div className="rg-fl-item-name">
                  {item.name}
                  {item.general ? (
                    <span className="rg-fl-check" title={item.source}> general info</span>
                  ) : (
                    item.check && <span className="rg-fl-check" title={item.source}> check</span>
                  )}
                </div>
                <div className="rg-fl-item-meta">
                  {item.serving} · {trim(item.carbsG)} g carbs · {item.sodiumKnown === false ? 'sodium not listed' : `${item.sodiumMg} mg sodium`}{item.caffeineMg ? ` · ${item.caffeineMg} mg caffeine` : ''}
                </div>
              </div>
              <div className="rg-fl-stepper">
                <button type="button" aria-label={`Less ${item.name}`} onClick={() => step(item.id, -0.5)} disabled={q === 0}>
                  −
                </button>
                <span aria-live="polite">{q}</span>
                <button type="button" aria-label={`More ${item.name}`} onClick={() => step(item.id, 0.5)}>
                  +
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <details className="rg-fl-custom">
        <summary>Add your own food or product</summary>
        <div className="rg-fl-custom-grid">
          <Field label="Name">
            <Input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="One serving is">
            <Input type="text" placeholder="e.g. 1 handful" value={form.serving} onChange={(e) => setForm({ ...form, serving: e.target.value })} />
          </Field>
          <Field label="Carbs (g)">
            <Input type="text" inputMode="decimal" value={form.carbs} onChange={(e) => setForm({ ...form, carbs: e.target.value.replace(/[^\d.]/g, '') })} />
          </Field>
          <Field label="Sodium (mg)" optional>
            <Input type="text" inputMode="decimal" value={form.sodium} onChange={(e) => setForm({ ...form, sodium: e.target.value.replace(/[^\d.]/g, '') })} />
          </Field>
          <Field label="Taste">
            <div className="seg" style={{ display: 'inline-flex' }} role="radiogroup" aria-label="Taste">
              {(['sweet', 'mild', 'savory'] as Taste[]).map((t) => (
                <label key={t} className="seg-opt">
                  <input type="radio" name="fuel-custom-taste" checked={form.taste === t} onChange={() => setForm({ ...form, taste: t })} />
                  {t === 'sweet' ? 'Sweet' : t === 'mild' ? 'Mild' : 'Savory'}
                </label>
              ))}
            </div>
          </Field>
        </div>
        <Button variant="secondary" type="button" onClick={addCustom} disabled={!form.name.trim() || form.carbs === ''}>
          Add to the list
        </Button>
      </details>

      <div className="rg-fl-sum">
        <div className="rg-fl-label">This hour</div>
        <div className="rg-fl-sum-row">
          <span>
            Carbs <strong>{trim(carbs)} g</strong> <em>(target {plan.carbsGHr.low}–{plan.carbsGHr.high})</em>
          </span>
          <span className="rg-fl-verdict">{verdict(carbs, plan.carbsGHr)}</span>
        </div>
        <Meter value={carbs} range={plan.carbsGHr} />
        <div className="rg-fl-sum-row">
          <span>
            Sodium <strong>{Math.round(sodium)} mg</strong> <em>(target {plan.sodiumMgHr.low}–{plan.sodiumMgHr.high})</em>
          </span>
          <span className="rg-fl-verdict">{verdict(sodium, plan.sodiumMgHr)}</span>
        </div>
        <Meter value={sodium} range={plan.sodiumMgHr} />
        {caffeine > 0 && (
          <div className="rg-fl-sum-row">
            <span>
              Caffeine <strong>{caffeine} mg</strong>
            </span>
          </div>
        )}
        {(chosen.length > 0 || drink) && (
          <p className="rg-fl-note" style={{ marginTop: 10 }}>
            For the whole {plan.hours} h run: about {trim(carbs * plan.hours)} g of carbs
            {drink && <>, {trim((drink.fluidMl * plan.hours) / 1000)} L of the drink</>}
            {chosen.length > 0 && <>, and {chosen.map((x) => `${trim(x.q * plan.hours)} × ${x.item.name}`).join(', ')}</>}.
          </p>
        )}
      </div>

      <FuelingScheduleTable
        plan={plan}
        system={system}
        distanceMi={distanceMi}
        pickedFoods={chosen.map((x) => x.item)}
        allFoods={items}
        drinkCarbsPerHour={drink?.carbsG ?? 0}
      />

      <p className="rg-fl-note" style={{ marginTop: 12 }}>
        Values are approximate. Store-bought values come from retailer listings, so check your own packet; rows tagged general info are typical values until we have the label; homemade values come from published food
        tables{drink ? `; honey is about ${Math.round(HONEY_CARB_FRACTION * 100)}% carbohydrate` : ''}. Product names belong to their owners, with no
        affiliation. Keep homemade food cool and eat it soon, and practise all of this on training runs first.
      </p>
    </div>
  );
}
