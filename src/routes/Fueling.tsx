import { useState } from 'react';
import { Button } from '../components/ui/Button';
import { Field, Input } from '../components/ui/Form';
import { PageHeader } from '../components/PageHeader';
import {
  estimateFuelingPlan,
  FUELING_LIMITS,
  GEL_CARBS_G,
  ML_PER_US_FL_OZ,
  type FuelConditions,
  type FuelingPlan,
  type FuelRange,
} from '../lib/fueling';
import './fueling.css';

type FluidUnit = 'oz' | 'ml';

const CONDITIONS: { id: FuelConditions; name: string; range: string }[] = [
  { id: 'cool', name: 'Cool', range: 'below 60°F' },
  { id: 'moderate', name: 'Moderate', range: '60–75°F' },
  { id: 'hot', name: 'Hot', range: 'above 75°F' },
];

const thousands = (n: number) => Math.round(n).toLocaleString('en-US');
const rangeText = (r: FuelRange, fmt: (n: number) => string = thousands) => `${fmt(r.low)}–${fmt(r.high)}`;
const hoursLabel = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;

function fluidNumber(ml: number, unit: FluidUnit): string {
  return unit === 'ml' ? thousands(ml) : (ml / ML_PER_US_FL_OZ).toFixed(1);
}
function fluidRange(r: FuelRange, unit: FluidUnit): string {
  return `${fluidNumber(r.low, unit)}–${fluidNumber(r.high, unit)} ${unit}`;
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

/** Fueling: a quick estimate of hourly carbs, fluid and sodium from weight, time on feet and
 * conditions. Calculated in the browser; nothing is saved or sent. See lib/fueling.ts. */
export function Fueling() {
  const [weight, setWeight] = useState('');
  const [hours, setHours] = useState('');
  const [conditions, setConditions] = useState<FuelConditions>('moderate');
  const [plan, setPlan] = useState<FuelingPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unit, setUnit] = useState<FluidUnit>('oz');

  const ready = weight.trim() !== '' && hours.trim() !== '';

  function calculate() {
    const result = estimateFuelingPlan(Number(weight), Number(hours), conditions);
    if (result.ok) {
      setPlan(result.plan);
      setError(null);
    } else {
      setPlan(null);
      setError(result.error);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Fueling"
        title="Plan your fueling"
        subtitle="No files needed. A starting point from general ranges, worked out on your device. Nothing is saved or sent."
      />

      <form
        className="rg-card rg-fl-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          calculate();
        }}
      >
        <div className="rg-fl-fields">
          <Field label="Body weight (lb)">
            <Input
              type="text"
              inputMode="decimal"
              placeholder={`${FUELING_LIMITS.minWeightLb}–${FUELING_LIMITS.maxWeightLb}`}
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
        </div>

        <Field label="Conditions">
          <div className="rg-fl-conditions" role="radiogroup" aria-label="Conditions">
            {CONDITIONS.map((c) => (
              <label key={c.id} className={`rg-fl-condition${conditions === c.id ? ' is-on' : ''}`}>
                <input type="radio" name="fuel-conditions" checked={conditions === c.id} onChange={() => setConditions(c.id)} />
                <span className="rg-fl-condition-name">{c.name}</span>
                <span className="rg-fl-condition-range">{c.range}</span>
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
      </form>

      {plan && (
        <>
          <div className="rg-fl-banner" role="note">
            <strong>Estimate, not measured.</strong> These come from general ranges for your weight and conditions. Start fluid at the
            low end, and replace these numbers with your own weigh-ins and sweat data when you have them.
          </div>

          <div className="rg-fl-unit">
            <span className="text-muted" style={{ fontSize: 13.5 }}>
              Fluid in
            </span>
            <div className="seg" style={{ display: 'inline-flex' }}>
              {(['oz', 'ml'] as FluidUnit[]).map((u) => (
                <label key={u} className="seg-opt">
                  <input type="radio" name="fuel-unit" checked={unit === u} onChange={() => setUnit(u)} />
                  {u}
                </label>
              ))}
            </div>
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
              <div className="rg-fl-value">{fluidRange(plan.fluidMlHr, unit)}/hr</div>
              <RangeBar low={fluidNumber(plan.fluidMlHr.low, unit)} high={fluidNumber(plan.fluidMlHr.high, unit)} start={0} />
              <div className="rg-fl-note">Start at the low end</div>
            </div>
            <div className="rg-card rg-fl-metric">
              <div className="rg-fl-label">Sodium per hour</div>
              <div className="rg-fl-value">{plan.sodiumMgHr.low.toFixed(0)}–{plan.sodiumMgHr.high.toFixed(0)} mg/hr</div>
              <RangeBar low={plan.sodiumMgHr.low.toFixed(0)} high={plan.sodiumMgHr.high.toFixed(0)} />
              <div className="rg-fl-note">With the fluid</div>
            </div>
          </div>

          <div className="rg-card rg-fl-totals">
            <table>
              <caption>
                Totals for {hoursLabel(plan.hours)}, {plan.conditions}
              </caption>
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
                  <td>{fluidRange(plan.totals.fluidMl, unit)}</td>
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
          </div>
        </>
      )}

      <p className="rg-fl-disclaimer">
        <strong>This is training analysis, not medical advice.</strong> The targets come from starting settings that still need checking
        against your own data, ideally with a sports dietitian. Try any change on training runs first, and if you have health concerns,
        talk to a professional.
      </p>
    </>
  );
}
