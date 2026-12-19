import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ML_PER_US_FL_OZ, lbToKg, type FuelingPlan, type UnitSystem } from '../lib/fueling';
import { clock, type ScheduleSlot } from '../lib/fuelingSchedule';
import { PRERUN_SOURCE_NOTE, prerunPlan } from '../lib/fuelingPrerun';

const trim = (n: number) => String(Number(n.toFixed(1)));
const thousands = (n: number) => Math.round(n).toLocaleString('en-US');
const SHOW_HOURS_NOTE = 12;

const CONDITION_NAMES = {
  cool: { us: 'Cool, below 60°F', metric: 'Cool, below 16°C' },
  moderate: { us: 'Moderate, 60–75°F', metric: 'Moderate, 16–24°C' },
  hot: { us: 'Hot, above 75°F', metric: 'Hot, above 24°C' },
} as const;

/** A one-page, printable cheat sheet for race day: the plan numbers, the meal before the start, the
 * schedule with tick boxes, and a short list of reminders. Opens over the page and prints on its own
 * (the page behind it is hidden when printing). Nothing here is stored or sent. */
export function FuelingCheatSheet({
  plan,
  system,
  nepal,
  interval,
  distance,
  slots,
  drinkPerSlot,
  avgPerHour,
  runMinutes,
  showMinutes,
  drinkSheetLine,
  onClose,
}: {
  plan: FuelingPlan;
  system: UnitSystem;
  nepal: boolean;
  interval: number;
  distance: number | null;
  slots: ScheduleSlot[];
  drinkPerSlot: number;
  avgPerHour: number;
  runMinutes: number;
  showMinutes: number;
  drinkSheetLine: ReactNode;
  onClose: () => void;
}) {
  const metric = system === 'metric';
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    document.body.classList.add('rg-fl-sheet-open');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    closeRef.current?.focus();
    return () => {
      document.body.classList.remove('rg-fl-sheet-open');
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const fluid = (ml: number) => (metric ? `${thousands(ml)} ml` : `${trim(ml / ML_PER_US_FL_OZ)} oz`);
  const fluidWhole = (ml: number) => (metric ? thousands(ml) : String(Math.round(ml / ML_PER_US_FL_OZ)));
  const unitName = metric ? 'ml' : 'oz';

  const pre = prerunPlan(plan.weightLb, plan.hours, nepal);
  const weightText = metric ? `${trim(Math.round(lbToKg(plan.weightLb) * 10) / 10)} kg` : `${Math.round(plan.weightLb)} lb`;
  const hoursText = `${Number.isInteger(plan.hours) ? plan.hours : plan.hours.toFixed(1)} h`;
  const distanceText = distance != null ? `${trim(distance)} ${metric ? 'km' : 'mi'}` : null;
  const summary = [weightText, hoursText, CONDITION_NAMES[plan.conditions][metric ? 'metric' : 'us'], distanceText, nepal ? 'Nepal foods' : 'US foods']
    .filter(Boolean)
    .join(' · ');
  const printedOn = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const caffeinated = slots.some((s) => s.eat && s.eat.item.caffeineMg > 0);

  const sheet = (
    <div
      className="rg-fl-sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rg-fl-sheet-panel" role="dialog" aria-modal="true" aria-label="Race-day fueling cheat sheet">
        <div className="rg-fl-sheet-bar">
          <span className="rg-fl-sheet-bar-title">Cheat sheet</span>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            Print
          </button>
          <button ref={closeRef} type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        <article className="rg-fl-sheet">
          <header className="rg-fl-sheet-head">
            <div className="rg-fl-sheet-kicker">The Runners Guru</div>
            <h2 className="rg-fl-sheet-title">Race-day fueling cheat sheet</h2>
            <p className="rg-fl-sheet-meta">{summary}</p>
          </header>

          <section className="rg-fl-sheet-sec">
            <h3>Your numbers, every hour</h3>
            <div className="rg-fl-sheet-nums">
              <div>
                <span className="rg-fl-sheet-numlabel">Carbs</span>
                <strong>{Math.round(plan.carbsStartGHr)} g</strong>
                <span className="rg-fl-sheet-numsub">to start; range {plan.carbsGHr.low}–{plan.carbsGHr.high} g</span>
              </div>
              <div>
                <span className="rg-fl-sheet-numlabel">Fluid</span>
                <strong>{fluid(plan.fluidMlHr.low)}</strong>
                <span className="rg-fl-sheet-numsub">
                  to start; range {fluidWhole(plan.fluidMlHr.low)}–{fluidWhole(plan.fluidMlHr.high)} {unitName}
                </span>
              </div>
              <div>
                <span className="rg-fl-sheet-numlabel">Sodium</span>
                <strong>
                  {plan.sodiumMgHr.low}–{plan.sodiumMgHr.high} mg
                </strong>
                <span className="rg-fl-sheet-numsub">with the fluid</span>
              </div>
            </div>
            <p className="rg-fl-sheet-drink">{drinkSheetLine}</p>
          </section>

          <section className="rg-fl-sheet-sec rg-fl-sheet-keep">
            <h3>Before the start</h3>
            <p>
              <strong>About {pre.mealHoursBefore} hours before:</strong> a meal with about{' '}
              <strong>
                {pre.carbsG.low}–{pre.carbsG.high} g of carbohydrate
              </strong>{' '}
              ({trim(pre.gPerKg.low)}–{trim(pre.gPerKg.high)} g per kg of your weight). Keep it low in fat and fibre: no fried food, big salads or lots of beans.
            </p>
            <div className="rg-fl-sheet-plates">
              {pre.plates.map((p) => (
                <div key={p.title} className="rg-fl-sheet-plate">
                  <div className="rg-fl-sheet-plate-title">{p.title}</div>
                  <ul>
                    {p.parts.map((x) => (
                      <li key={x.text}>
                        {x.text} <span>{x.carbsG} g</span>
                      </li>
                    ))}
                  </ul>
                  <div className="rg-fl-sheet-plate-total">About {p.carbsG} g</div>
                </div>
              ))}
            </div>
            <p className="rg-fl-sheet-small">
              Your range is about {trim(pre.platesWorth.low)}–{trim(pre.platesWorth.high)} plates' worth. Make a plate bigger with another banana (27 g) or a
              tablespoon of honey (17 g), or eat what sits well and use the top-up below.
            </p>
            <p>
              <strong>Fluid:</strong> about {fluidWhole(pre.fluidMl.low)}–{fluidWhole(pre.fluidMl.high)} {unitName} of water, sipped slowly from about 4 hours before
              the start, not all at once.
            </p>
            <p>
              <strong>Top-up, {pre.topUpMinutesBefore} minutes before:</strong> about {pre.topUpCarbsG.low}–{pre.topUpCarbsG.high} g of carbohydrate, such as a banana
              (27 g) or a date (18 g). If it upsets your stomach, skip it.
            </p>
          </section>

          <section className="rg-fl-sheet-sec">
            <h3>During the run: eat every {interval} minutes</h3>
            {slots.length === 0 ? (
              <p>The run is shorter than one interval, so there is nothing to schedule. Sip the drink steadily.</p>
            ) : (
              <>
                <table className="rg-fl-sheet-table">
                  <thead>
                    <tr>
                      <th scope="col" aria-label="Done" />
                      <th scope="col">Time</th>
                      {distance != null && <th scope="col">{metric ? 'Km' : 'Mile'}</th>}
                      <th scope="col">Eat</th>
                      <th scope="col">Sip</th>
                      <th scope="col" className="rg-fl-sheet-num">
                        Carbs
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {slots.map((s) => (
                      <tr key={s.minute}>
                        <td>
                          <span className="rg-fl-sheet-box" />
                        </td>
                        <td className="rg-fl-sheet-time">{clock(s.minute)}</td>
                        {distance != null && <td>{s.distance != null ? trim(s.distance) : ''}</td>}
                        <td>
                          {s.eat ? (
                            <>
                              <span className={`rg-fl-taste rg-fl-taste-${s.eat.item.taste}`} aria-label={s.eat.item.taste} />
                              {s.eat.servings === 1 ? '' : `${trim(s.eat.servings)} × `}
                              {s.eat.item.name}
                            </>
                          ) : (
                            <span className="rg-fl-sheet-dim">Drink only</span>
                          )}
                        </td>
                        <td className="rg-fl-nowrap">{fluid(s.fluidMl)}</td>
                        <td className="rg-fl-sheet-num">{trim(s.foodCarbsG + drinkPerSlot)} g</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="rg-fl-sheet-small">
                  About {Math.round(avgPerHour)} g of carbs an hour (food plus the drink). Dots show taste: <span className="rg-fl-taste rg-fl-taste-sweet" /> sweet,{' '}
                  <span className="rg-fl-taste rg-fl-taste-mild" /> mild, <span className="rg-fl-taste rg-fl-taste-savory" /> savory.
                  {caffeinated && ' Caffeinated items are spaced at least 2 hours apart.'}
                  {runMinutes > showMinutes && ` Shows the first ${SHOW_HOURS_NOTE} hours; keep rotating the same way after that.`}
                  {distance != null && ' Distances assume an even pace, so go by the clock, not the marker.'}
                </p>
              </>
            )}
          </section>

          <section className="rg-fl-sheet-sec rg-fl-sheet-keep">
            <h3>Reminders for the whole race</h3>
            <ul className="rg-fl-sheet-remind">
              <li>Start eating and sipping in the first 20 to 30 minutes, before you feel hungry or thirsty.</li>
              <li>Go by the clock. Eat at the times in the table, not when you reach a marker.</li>
              <li>Sip little and often. Start at the low end of your fluid range and do not force fluid.</li>
              <li>Keep the salt in your drink as in the recipe. Do not add extra on race day without trying it in training.</li>
              <li>Swap sweet, mild and savory foods as the table does. The same sweet thing for hours can kill your appetite.</li>
              <li>
                If your stomach turns, slow down and sip water. Take mild food (such as {nepal ? 'a banana, plain rice or chiura' : 'a banana or plain rice'}), then
                build back up gently.
              </li>
              <li>Nothing new on race day. Try everything on this sheet on your training runs first.</li>
            </ul>
          </section>

          <footer className="rg-fl-sheet-foot">
            <p>
              <strong>General guidance, not medical advice.</strong> These are starting points to test in training, ideally with a sports dietitian. If you have a
              health condition, ask a professional first. {PRERUN_SOURCE_NOTE}
            </p>
            <p>
              Made with The Runners Guru · therunnersguru.com · Printed {printedOn}
            </p>
          </footer>
        </article>
      </div>
    </div>
  );

  return createPortal(sheet, document.body);
}
