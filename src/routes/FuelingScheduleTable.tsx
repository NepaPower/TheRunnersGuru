import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ML_PER_US_FL_OZ, type FuelingPlan, type UnitSystem } from '../lib/fueling';
import type { FoodItem } from '../lib/fuelingFoods';
import { buildSchedule, clock, eatablePool } from '../lib/fuelingSchedule';
import { loadSaved, updateSaved } from '../lib/fuelingSaved';
import { FuelingCheatSheet } from './FuelingCheatSheet';
import { FuelingReminders } from './FuelingReminders';

const INTERVALS = [15, 20, 30] as const;
const SHOW_HOURS = 12;
const KM_PER_MILE = 1.609344;

const trim = (n: number) => String(Number(n.toFixed(1)));

/** Run-day schedule: what to eat and drink every 15, 20 or 30 minutes, rotating foods and flavours so
 * the same sweet thing does not come round again and again. Built from the plan's targets, the foods the
 * runner picked in the hour planner (or a default mix if none), and the distance if one was entered.
 * Distances assume an even pace: go by the clock, not the mile marker. */
export function FuelingScheduleTable({
  plan,
  system,
  distanceMi,
  pickedFoods,
  allFoods,
  drinkCarbsPerHour,
  drinkLine,
  drinkSheetLine,
  nepal,
}: {
  plan: FuelingPlan;
  system: UnitSystem;
  distanceMi: number | null;
  pickedFoods: FoodItem[];
  allFoods: FoodItem[];
  drinkCarbsPerHour: number;
  drinkLine: ReactNode;
  /** The same drink recipe without the on-screen "change it" sentence, for the printed sheet. */
  drinkSheetLine: ReactNode;
  nepal: boolean;
}) {
  const [interval, setInterval] = useState<(typeof INTERVALS)[number]>(() => loadSaved().interval);
  useEffect(() => {
    updateSaved({ interval });
  }, [interval]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const metric = system === 'metric';

  const picked = eatablePool(pickedFoods);
  const usingPicked = picked.length > 0;
  const pool = usingPicked ? picked : eatablePool(allFoods);

  const foodCarbsPerHour = Math.max(0, plan.carbsStartGHr - drinkCarbsPerHour);
  const runMinutes = Math.round(plan.hours * 60);
  const showMinutes = Math.min(runMinutes, SHOW_HOURS * 60);
  const distance = distanceMi == null ? null : metric ? distanceMi * KM_PER_MILE : distanceMi;

  const slots = buildSchedule({ runMinutes, showMinutes, intervalMin: interval, foodCarbsPerHour, fluidMlPerHour: plan.fluidMlHr.low, pool, distance });

  const caffeinated = pool.some((f) => f.caffeineMg > 0);
  const drinkPerSlot = (drinkCarbsPerHour * interval) / 60;
  const fluid = (ml: number) => (metric ? `${Math.round(ml)} ml` : `${trim(ml / ML_PER_US_FL_OZ)} oz`);
  const foodTotal = slots.reduce((s, x) => s + x.foodCarbsG, 0);
  const totalCarbs = foodTotal + drinkPerSlot * slots.length;
  const avgPerHour = slots.length > 0 ? totalCarbs / ((slots.length * interval) / 60) : 0;

  return (
    <div className="rg-card rg-fl-sched">
      <div className="rg-fl-sched-head">
        <h3 className="rg-fl-sched-title">Your run-day schedule</h3>
        <div className="rg-fl-sched-actions">
          <button type="button" className="btn btn-secondary rg-fl-sheet-btn" aria-expanded={remindersOpen} onClick={() => setRemindersOpen((o) => !o)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="2" />
              <path d="M16 3v4M8 3v4M3 10h18" />
              <path d="M12 13v3l2 1" />
            </svg>
            Add to calendar
          </button>
          <button ref={openerRef} type="button" className="btn btn-primary rg-fl-sheet-btn" onClick={() => setSheetOpen(true)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9V3h12v6" />
              <rect x="3" y="9" width="18" height="8" rx="1.5" />
              <path d="M7 14h10v7H7z" />
            </svg>
            Cheat sheet · print
          </button>
        </div>
      </div>
      {remindersOpen && (
        <FuelingReminders
          slots={slots}
          distance={distance}
          metric={metric}
          drinkPerSlot={drinkPerSlot}
          fluidText={fluid}
          onClose={() => setRemindersOpen(false)}
        />
      )}
      <p className="rg-fl-note" style={{ margin: '4px 0 12px' }}>
        {usingPicked
          ? 'Built from the foods you picked.'
          : `Built from a default mix of ${nepal ? 'Nepal' : 'US'} foods. Choose your own under Make it yours.`}{' '}
        Foods and flavours rotate, so it is never the same sweet thing twice in a row.
      </p>

      <div className="rg-fl-pc" style={{ marginBottom: 10 }}>
        <span className="rg-fl-label">Eat every</span>
        <div className="seg" style={{ display: 'inline-flex' }} role="radiogroup" aria-label="How often to eat">
          {INTERVALS.map((m) => (
            <label key={m} className="seg-opt">
              <input type="radio" name="fuel-interval" checked={interval === m} onChange={() => setInterval(m)} />
              {m} min
            </label>
          ))}
        </div>
      </div>

      {slots.length === 0 ? (
        <p className="rg-fl-note">The run is shorter than one interval, so there is nothing to schedule. Sip the drink steadily.</p>
      ) : (
        <>
          <div className="rg-fl-sched-wrap">
            <table className="rg-fl-sched-table">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  {distance != null && <th scope="col">{metric ? 'Km' : 'Mile'}</th>}
                  <th scope="col">Eat</th>
                  <th scope="col">Sip</th>
                  <th scope="col" className="rg-fl-num">
                    Carbs
                  </th>
                </tr>
              </thead>
              <tbody>
                {slots.map((s) => (
                  <tr key={s.minute}>
                    <td className="rg-fl-sched-time">{clock(s.minute)}</td>
                    {distance != null && <td>{s.distance != null ? trim(s.distance) : ''}</td>}
                    <td>
                      {s.eat ? (
                        <>
                          <span className={`rg-fl-taste rg-fl-taste-${s.eat.item.taste}`} title={s.eat.item.taste} aria-label={s.eat.item.taste} />
                          {s.eat.servings === 1 ? '' : `${trim(s.eat.servings)} × `}
                          {s.eat.item.name}
                        </>
                      ) : (
                        <span className="text-muted">Drink only</span>
                      )}
                    </td>
                    <td className="rg-fl-nowrap">{fluid(s.fluidMl)}</td>
                    <td className="rg-fl-num">{trim(s.foodCarbsG + drinkPerSlot)} g</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="rg-fl-drinkline">{drinkLine}</p>
          <p className="rg-fl-note" style={{ marginTop: 8 }}>
            About {Math.round(avgPerHour)} g of carbs an hour here (food plus the drink), against a start of {Math.round(plan.carbsStartGHr)} g/hr.
            {drinkCarbsPerHour > 0 && ' The sip is your homemade drink.'} Dots show taste: <span className="rg-fl-taste rg-fl-taste-sweet" /> sweet,{' '}
            <span className="rg-fl-taste rg-fl-taste-mild" /> mild, <span className="rg-fl-taste rg-fl-taste-savory" /> savory.
            {caffeinated && ' Caffeinated items are spaced at least 2 hours apart; go by what you have practised.'}
            {pool.length === 1 && ' Only one food is picked, so it repeats; pick two or three to rotate.'}
            {runMinutes > showMinutes && ` Showing the first ${SHOW_HOURS} hours; keep rotating the same way after that.`}
            {distance != null && ' Distances assume an even pace, so go by the clock, not the marker.'}
          </p>
        </>
      )}
      {sheetOpen && (
        <FuelingCheatSheet
          plan={plan}
          system={system}
          nepal={nepal}
          interval={interval}
          distance={distance}
          slots={slots}
          drinkPerSlot={drinkPerSlot}
          avgPerHour={avgPerHour}
          runMinutes={runMinutes}
          showMinutes={showMinutes}
          drinkSheetLine={drinkSheetLine}
          onClose={() => {
            setSheetOpen(false);
            openerRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}
