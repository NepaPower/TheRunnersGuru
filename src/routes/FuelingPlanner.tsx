import { useEffect, useState, type ReactNode } from 'react';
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
import { loadSaved, updateSaved } from '../lib/fuelingSaved';
import { FuelingScheduleTable } from './FuelingScheduleTable';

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

/** A closed-by-default section: a title, a one-line summary of what is set, and the controls inside. */
function Section({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  return (
    <details className="rg-fl-acc">
      <summary>
        <span className="rg-fl-acc-title">{title}</span>
        <span className="rg-fl-acc-sum">{summary}</span>
      </summary>
      <div className="rg-fl-acc-body">{children}</div>
    </details>
  );
}

/** The plan first, then the pickers. The run-day schedule is at the top and works with no picking (it uses a
 * default mix); everything under "Make it yours" is optional and closed until opened, and the schedule
 * updates as it changes. Where the runner runs and how they fuel come from the form above. Store-bought
 * values come from the owner's library (US only); homemade values from composition tables. All approximate;
 * see lib/fuelingFoods.ts. */
export function FuelingPlanner({
  plan,
  system,
  distanceMi,
  location,
  storeRoute,
}: {
  plan: FuelingPlan;
  system: UnitSystem;
  distanceMi: number | null;
  location: FuelLocation;
  storeRoute: boolean;
}) {
  const [saved] = useState(loadSaved); // what was picked last time, kept in this browser only
  const [qty, setQty] = useState<Record<string, number>>(saved.qty);
  const [drinkCarbs, setDrinkCarbs] = useState(saved.drinkCarbs);
  const [sweetener, setSweetener] = useState<Sweetener>(saved.sweetener);
  const [custom, setCustom] = useState<FoodItem[]>(saved.custom);
  const [form, setForm] = useState<{ name: string; serving: string; carbs: string; sodium: string; taste: Taste }>({ name: '', serving: '', carbs: '', sodium: '', taste: 'mild' });

  useEffect(() => {
    updateSaved({ qty, drinkCarbs, sweetener, custom });
  }, [qty, drinkCarbs, sweetener, custom]);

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

  const drinkRecipe: ReactNode = drink ? (
    <>
      <strong>Your drink, per hour:</strong> {fluidText} of water + {trim(drink.sweetenerG)} g {drink.sweetener} (about{' '}
      {tablespoonLabel(drink.sweetenerG, drink.sweetener === 'honey' ? 21 : SUGAR_G_PER_TBSP)}) + {trim(drink.saltG)} g salt (about{' '}
      {teaspoonLabel(drink.saltG)}).
    </>
  ) : (
    <>
      <strong>Drink:</strong> about {fluidText} an hour, as water or the drink mix you use.
    </>
  );
  const drinkLine: ReactNode = drink ? <>{drinkRecipe} Change it under Make it yours.</> : drinkRecipe;

  return (
    <>
      <FuelingScheduleTable
        plan={plan}
        system={system}
        distanceMi={distanceMi}
        pickedFoods={chosen.map((x) => x.item)}
        allFoods={items}
        drinkCarbsPerHour={drink?.carbsG ?? 0}
        drinkLine={drinkLine}
        drinkSheetLine={drinkRecipe}
        nepal={nepal}
      />

      <div className="rg-card rg-fl-more">
        <h3 className="rg-fl-more-title">Make it yours</h3>
        <p className="rg-fl-note" style={{ marginTop: 0 }}>
          All optional. The schedule above updates as you change anything here.
        </p>

        <Section
          title="Choose your foods"
          summary={chosen.length > 0 ? `${chosen.length} picked · ${trim(carbs)} g carbs this hour` : 'Using a default mix'}
        >
          {nepal && (
            <p className="rg-fl-note" style={{ marginTop: 0 }}>
              Items tagged "general info" use typical values because we could not find the pack label yet. Use Add your own food below to enter the
              numbers from your pack, and we will update the list when we have the labels.
            </p>
          )}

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
        </Section>

        {drink && (
          <Section title="Your homemade drink" summary={`${trim(drink.carbsG)} g carbs from the drink, ${drink.sweetener}`}>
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
          </Section>
        )}

        {!store && (
          <Section title="Drinks you already have" summary="Orange juice, Coke, coconut water and more">
            <p className="rg-fl-note" style={{ margin: '0 0 8px' }}>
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
          </Section>
        )}

        <p className="rg-fl-note" style={{ marginTop: 14 }}>
          Values are approximate. Store-bought values come from retailer listings, so check your own packet; rows tagged general info are typical values
          until we have the label; homemade values come from published food tables{drink ? `; honey is about ${Math.round(HONEY_CARB_FRACTION * 100)}% carbohydrate` : ''}.
          Product names belong to their owners, with no affiliation. Keep homemade food cool and eat it soon, and practise all of this on training runs first.
        </p>
      </div>
    </>
  );
}
