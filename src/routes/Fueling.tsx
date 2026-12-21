import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { Field, Input } from '../components/ui/Form';
import { PageHeader } from '../components/PageHeader';
import { PreviewEndedPanel } from '../components/PreviewNotice';
import { useAccess } from '../state/useAccess';
import {
  estimateFuelingPlan,
  FUELING_LIMITS,
  FUELING_LIMITS_KG,
  GEL_CARBS_G,
  kgToLb,
  lbToKg,
  ML_PER_US_FL_OZ,
  type FuelConditions,
  type FuelingPlan,
  type FuelRange,
  type UnitSystem,
} from '../lib/fueling';
import type { FuelLocation } from '../lib/fuelingFoods';
import { clearSavedFueling, loadSaved, updateSaved } from '../lib/fuelingSaved';
import { FuelingPlanner } from './FuelingPlanner';
import './fueling.css';

const UNITS_KEY = 'rg-fueling-units';
const KM_PER_MILE = 1.609344;
const MAX_DISTANCE_MI = 1000;

/** The remembered choice, or US the first time. Storage can be blocked, so this never throws. */
function savedSystem(): UnitSystem {
  try {
    return localStorage.getItem(UNITS_KEY) === 'metric' ? 'metric' : 'us';
  } catch {
    return 'us';
  }
}

/** Country and units move together: United States is lb, °F, oz; Nepal is kg, °C, ml. */
const PLACES: { id: FuelLocation; name: string; sub: string; units: string }[] = [
  { id: 'us', name: 'United States', sub: 'Gels, chews, real food and everyday drinks', units: 'lb, °F, oz' },
  { id: 'nepal', name: 'Nepal', sub: 'Local foods: chiura, rice and daal, dal moth', units: 'kg, °C, ml' },
];
const placeFor = (system: UnitSystem): FuelLocation => (system === 'metric' ? 'nepal' : 'us');
const systemFor = (place: FuelLocation): UnitSystem => (place === 'nepal' ? 'metric' : 'us');

const CONDITIONS: { id: FuelConditions; name: string; us: string; metric: string }[] = [
  { id: 'cool', name: 'Cool', us: 'below 60°F', metric: 'below 16°C' },
  { id: 'moderate', name: 'Moderate', us: '60–75°F', metric: '16–24°C' },
  { id: 'hot', name: 'Hot', us: 'above 75°F', metric: 'above 24°C' },
];

const thousands = (n: number) => Math.round(n).toLocaleString('en-US');
const rangeText = (r: FuelRange, fmt: (n: number) => string = thousands) => `${fmt(r.low)}–${fmt(r.high)}`;
const hoursLabel = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;

function fluidNumber(ml: number, system: UnitSystem): string {
  return system === 'metric' ? thousands(ml) : (ml / ML_PER_US_FL_OZ).toFixed(1);
}
function fluidRange(r: FuelRange, system: UnitSystem): string {
  return `${fluidNumber(r.low, system)}–${fluidNumber(r.high, system)} ${system === 'metric' ? 'ml' : 'oz'}`;
}

/** A thin bar from low to high with a tick showing where to start. */
function RangeBar({ low, high, start }: { low: string; high: string; start?: number }) {
  return (
    <div className="rg-fl-range" aria-hidden="true">
      <div className="rg-fl-range-bar">
        {start !== undefined && <span className="rg-fl-range-start" style={{ left: `${Math.round(start * 1000) / 10}%` }} />}
      </div>
      <div className="rg-fl-range-ends">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}

const along = (value: number, low: number, high: number) => (high > low ? Math.min(Math.max((value - low) / (high - low), 0), 1) : 0);

type Computed = { ok: true; plan: FuelingPlan; distanceMi: number | null } | { ok: false; error: string };

/** Checks what was typed and works out the plan. Pure, so it can run on a click or when a saved plan is restored. */
function computePlan(weight: string, hours: string, distance: string, conditions: FuelConditions, metric: boolean): Computed {
  const typed = Number(weight);
  if (metric && Number.isFinite(typed) && (typed < FUELING_LIMITS_KG.minKg || typed > FUELING_LIMITS_KG.maxKg)) {
    return { ok: false, error: `Body weight (kg) must be between ${FUELING_LIMITS_KG.minKg} and ${FUELING_LIMITS_KG.maxKg}.` };
  }
  let miles: number | null = null;
  if (distance.trim() !== '') {
    const d = Number(distance);
    miles = metric ? d / KM_PER_MILE : d;
    if (!Number.isFinite(d) || d <= 0 || miles > MAX_DISTANCE_MI) {
      return { ok: false, error: `Distance must be more than 0 and at most ${metric ? Math.round(MAX_DISTANCE_MI * KM_PER_MILE) : MAX_DISTANCE_MI} ${metric ? 'km' : 'miles'}, or leave it blank.` };
    }
  }
  const result = estimateFuelingPlan(metric ? kgToLb(typed) : typed, Number(hours), conditions);
  return result.ok ? { ok: true, plan: result.plan, distanceMi: miles } : { ok: false, error: result.error };
}

/** Fueling: a quick estimate of hourly carbs, fluid and sodium from weight, time on feet and
 * conditions. Worked out in the browser; what is typed is remembered in this browser only (lib/fuelingSaved.ts)
 * and nothing is sent. See lib/fueling.ts.
 * One toggle switches the whole page between US (lb, °F, fl oz) and metric (kg, °C, ml). */
export function Fueling() {
  const access = useAccess();
  const [saved] = useState(loadSaved); // what was typed last time, kept in this browser only
  const [system, setSystem] = useState<UnitSystem>(savedSystem);
  const [weight, setWeight] = useState(saved.weight); // as typed, in the current system's unit
  const [hours, setHours] = useState(saved.hours);
  const [distance, setDistance] = useState(saved.distance); // optional, as typed, in miles or km
  const [conditions, setConditions] = useState<FuelConditions>(saved.conditions);
  const [location, setLocation] = useState<FuelLocation>(() => placeFor(savedSystem())); // follows the saved units
  const [storeRoute, setStoreRoute] = useState(saved.storeRoute); // US only: store-bought products instead of homemade
  // A plan that was on screen last time comes straight back.
  const [restored] = useState(() =>
    saved.calculated && saved.weight.trim() !== '' && saved.hours.trim() !== ''
      ? computePlan(saved.weight, saved.hours, saved.distance, saved.conditions, savedSystem() === 'metric')
      : null,
  );
  const [plan, setPlan] = useState<FuelingPlan | null>(restored?.ok ? restored.plan : null);
  const [distanceMi, setDistanceMi] = useState<number | null>(restored?.ok ? restored.distanceMi : null); // as calculated, always miles
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    updateSaved({ weight, hours, distance, conditions, storeRoute });
  }, [weight, hours, distance, conditions, storeRoute]);

  const metric = system === 'metric';
  const ready = weight.trim() !== '' && hours.trim() !== '';

  /** Switches the system and converts any typed weight, so the number still means the same person. */
  function applySystem(next: UnitSystem) {
    if (next === system) return;
    const typed = Number(weight);
    if (weight.trim() !== '' && Number.isFinite(typed)) {
      const converted = next === 'metric' ? lbToKg(typed) : kgToLb(typed);
      // kg to one decimal, lb as a whole number, so converting there and back returns what was typed
      setWeight(String(next === 'metric' ? Math.round(converted * 10) / 10 : Math.round(converted)));
    }
    const typedDistance = Number(distance);
    if (distance.trim() !== '' && Number.isFinite(typedDistance)) {
      // one decimal each way: 26.2 mi is 42.2 km and back is 26.2 mi
      setDistance(String(Math.round((next === 'metric' ? typedDistance * KM_PER_MILE : typedDistance / KM_PER_MILE) * 10) / 10));
    }
    setSystem(next);
    setError(null);
    try {
      localStorage.setItem(UNITS_KEY, next);
    } catch {
      // private windows and blocked storage just forget the choice
    }
  }

  /** Units drive the country: choosing metric means Nepal, choosing US units means the United States. */
  function changeSystem(next: UnitSystem) {
    applySystem(next);
    setLocation(placeFor(next));
  }

  /** And the country drives the units, so the two never disagree. */
  function changeLocation(next: FuelLocation) {
    setLocation(next);
    applySystem(systemFor(next));
  }

  function calculate() {
    const result = computePlan(weight, hours, distance, conditions, metric);
    if (result.ok) {
      setPlan(result.plan);
      setDistanceMi(result.distanceMi);
      setError(null);
      updateSaved({ calculated: true });
    } else {
      setPlan(null);
      setError(result.error);
      updateSaved({ calculated: false });
    }
  }

  /** Forgets the saved plan on this device and empties the form. Units and country stay as they are. */
  function startOver() {
    clearSavedFueling();
    setWeight('');
    setHours('');
    setDistance('');
    setConditions('moderate');
    setStoreRoute(false);
    setPlan(null);
    setDistanceMi(null);
    setError(null);
    setConfirmReset(false);
  }

  // 7-day preview over: the tool closes (a saved plan stays on this device for when time is added).
  if (access.loading) return null;
  if (access.status.kind === 'ended') {
    return (
      <div className="rg-fl-page">
        <PageHeader eyebrow="Fueling" title="Plan your fueling" />
        <PreviewEndedPanel what="Fueling" />
      </div>
    );
  }

  return (
    <div className="rg-fl-page">
      <PageHeader
        eyebrow="Fueling"
        title="Plan your fueling"
        subtitle="No files needed. A starting point from general ranges, worked out on your device. What you type stays in this browser, so your plan is here when you come back. It is never sent anywhere or saved to your account."
        action={
          <Link to="/home" className="btn btn-secondary rg-fl-home">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Home
          </Link>
        }
      />

      <div className="rg-fl-layout">
        <div className="rg-fl-left">
      <div className="rg-fl-system">
        <span className="text-muted" style={{ fontSize: 13.5 }}>
          Units
        </span>
        <div className="seg" style={{ display: 'inline-flex' }} role="radiogroup" aria-label="Measurement system">
          <label className="seg-opt">
            <input type="radio" name="fuel-system" checked={!metric} onChange={() => changeSystem('us')} />
            US · lb, °F, oz
          </label>
          <label className="seg-opt">
            <input type="radio" name="fuel-system" checked={metric} onChange={() => changeSystem('metric')} />
            Metric · kg, °C, ml
          </label>
        </div>
      </div>

      <div className="rg-card rg-fl-where">
        <div className="rg-fl-card-title">Where do you run?</div>
        <p className="rg-fl-note rg-fl-countries">Currently available for two countries only: the United States and Nepal.</p>
        <div className="rg-fl-tiles" role="radiogroup" aria-label="Where you run">
          {PLACES.map((p) => (
            <label key={p.id} className={`rg-fl-tile${location === p.id ? ' is-on' : ''}`}>
              <input type="radio" name="fuel-location" checked={location === p.id} onChange={() => changeLocation(p.id)} />
              <span className="rg-fl-tile-name">{p.name}</span>
              <span className="rg-fl-tile-sub">{p.sub}</span>
              <span className="rg-fl-tile-units">Units: {p.units}</span>
            </label>
          ))}
        </div>
        {location === 'us' ? (
          <div className="rg-fl-fuelpick">
            <span className="rg-fl-label">Fuel with</span>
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
        ) : (
          <p className="rg-fl-note" style={{ margin: '12px 0 0' }}>
            Homemade and local foods only. Gels and store-bought products are not covered for Nepal.
          </p>
        )}
      </div>

      <form
        className="rg-card rg-fl-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          calculate();
        }}
      >
        <div className="rg-fl-fields">
          <Field label={`Body weight (${metric ? 'kg' : 'lb'})`}>
            <Input
              type="text"
              inputMode="decimal"
              placeholder={metric ? `${FUELING_LIMITS_KG.minKg}–${FUELING_LIMITS_KG.maxKg}` : `${FUELING_LIMITS.minWeightLb}–${FUELING_LIMITS.maxWeightLb}`}
              value={weight}
              onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ''))}
            />
          </Field>
          <Field label="Time on feet (hours)">
            <Input
              type="text"
              inputMode="decimal"
              placeholder={`${FUELING_LIMITS.minHours}–${FUELING_LIMITS.maxHours}`}
              value={hours}
              onChange={(e) => setHours(e.target.value.replace(/[^\d.]/g, ''))}
            />
          </Field>
          <Field label={`Distance (${metric ? 'km' : 'miles'})`} optional>
            <Input
              type="text"
              inputMode="decimal"
              placeholder={metric ? 'e.g. 42.2' : 'e.g. 26.2'}
              value={distance}
              onChange={(e) => setDistance(e.target.value.replace(/[^\d.]/g, ''))}
            />
          </Field>
        </div>

        <Field label="Conditions">
          <div className="rg-fl-conditions" role="radiogroup" aria-label="Conditions">
            {CONDITIONS.map((c) => (
              <label key={c.id} className={`rg-fl-condition${conditions === c.id ? ' is-on' : ''}`}>
                <input type="radio" name="fuel-conditions" checked={conditions === c.id} onChange={() => setConditions(c.id)} />
                <span className="rg-fl-condition-name">{c.name}</span>
                <span className="rg-fl-condition-range">{metric ? c.metric : c.us}</span>
              </label>
            ))}
          </div>
        </Field>

        {error && <div className="rg-auth-error">{error}</div>}

        <div className="rg-fl-submit">
          <span className="text-muted" style={{ fontSize: 13.5 }}>
            {ready ? 'Ready to calculate' : 'Enter weight and hours'}
          </span>
          <Button variant="primary" type="submit" disabled={!ready}>
            Calculate plan
          </Button>
        </div>
        {(plan || weight.trim() !== '' || hours.trim() !== '') && (
          <div className="rg-fl-saved">
            <span>Saved on this device, so it is here when you come back.</span>
            <button type="button" className="rg-fl-startover" onClick={() => setConfirmReset(true)}>
              Start over
            </button>
          </div>
        )}
      </form>
        </div>

        <div className="rg-fl-right">
      {!plan && (
        <div className="rg-card rg-fl-empty">
          <div className="rg-fl-label">Your plan will appear here</div>
          <p>Enter your weight and time on feet, choose the conditions, then press Calculate plan.</p>
          <ul>
            <li>Carbs, fluid and sodium per hour</li>
            <li>Totals for the whole run, including about how many gels</li>
            <li>Where to start within each range</li>
          </ul>
        </div>
      )}

      {plan && (
        <>
          <div className="rg-fl-banner" role="note">
            <strong>Estimates, not measurements.</strong> Start fluid at the low end, and swap in your own weigh-ins and sweat data when you have them.
          </div>

          <div className="rg-fl-cards">
            <div className="rg-card rg-fl-metric">
              <div className="rg-fl-label">Carbs per hour</div>
              <div className="rg-fl-value">{plan.carbsGHr.low.toFixed(0)}–{plan.carbsGHr.high.toFixed(0)} g/hr</div>
              <RangeBar
                low={plan.carbsGHr.low.toFixed(0)}
                high={plan.carbsGHr.high.toFixed(0)}
                start={along(plan.carbsStartGHr, plan.carbsGHr.low, plan.carbsGHr.high)}
              />
              <div className="rg-fl-note">Start at {plan.carbsStartGHr.toFixed(0)} g/hr</div>
            </div>
            <div className="rg-card rg-fl-metric">
              <div className="rg-fl-label">Fluid per hour</div>
              <div className="rg-fl-value">{fluidRange(plan.fluidMlHr, system)}/hr</div>
              <RangeBar low={fluidNumber(plan.fluidMlHr.low, system)} high={fluidNumber(plan.fluidMlHr.high, system)} start={0} />
              <div className="rg-fl-note">Start at the low end</div>
            </div>
            <div className="rg-card rg-fl-metric">
              <div className="rg-fl-label">Sodium per hour</div>
              <div className="rg-fl-value">{plan.sodiumMgHr.low.toFixed(0)}–{plan.sodiumMgHr.high.toFixed(0)} mg/hr</div>
              <RangeBar low={plan.sodiumMgHr.low.toFixed(0)} high={plan.sodiumMgHr.high.toFixed(0)} />
              <div className="rg-fl-note">With the fluid</div>
            </div>
          </div>

          <details className="rg-card rg-fl-totals">
            <summary>
              <span className="rg-fl-acc-title">Totals for {hoursLabel(plan.hours)}, {plan.conditions}</span>
              <span className="rg-fl-acc-sum">
                {rangeText(plan.totals.carbsG)} g carbs · {fluidRange(plan.totals.fluidMl, system)} fluid
              </span>
            </summary>
            <table>
              <tbody>
                <tr>
                  <th scope="row">Carbs</th>
                  <td>{rangeText(plan.totals.carbsG)} g</td>
                </tr>
                <tr>
                  <th scope="row">Calories from carbs</th>
                  <td>{rangeText(plan.totals.carbKcal)} kcal</td>
                </tr>
                <tr>
                  <th scope="row">Gels</th>
                  <td>
                    About {plan.totals.gels.low}–{plan.totals.gels.high} ({GEL_CARBS_G} g each)
                  </td>
                </tr>
                <tr>
                  <th scope="row">Fluid</th>
                  <td>{fluidRange(plan.totals.fluidMl, system)}</td>
                </tr>
                <tr>
                  <th scope="row">Sodium</th>
                  <td>{rangeText(plan.totals.sodiumMg)} mg</td>
                </tr>
              </tbody>
            </table>
            <p className="rg-fl-note" style={{ marginTop: 10 }}>
              Each hour is the same in this plan: one set of conditions for the whole time on feet.
            </p>
          </details>

          <FuelingPlanner plan={plan} system={system} distanceMi={distanceMi} location={location} storeRoute={storeRoute} />
        </>
      )}
        </div>
      </div>

      <p className="rg-fl-disclaimer">
        <strong>This is training analysis, not medical advice.</strong> The targets come from starting settings that still need checking
        against your own data, ideally with a sports dietitian. Try any change on training runs first, and if you have health concerns,
        talk to a professional.
      </p>
      {confirmReset && (
        <Dialog
          title="Start over?"
          onDismiss={() => setConfirmReset(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirmReset(false)}>
                Keep my plan
              </Button>
              <Button variant="primary" onClick={startOver}>
                Start over
              </Button>
            </>
          }
        >
          This clears the weight, time, distance, foods and drink you saved on this device. Your units and country stay as they are.
        </Dialog>
      )}
    </div>
  );
}
