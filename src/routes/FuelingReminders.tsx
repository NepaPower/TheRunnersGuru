import { useState } from 'react';
import { buildIcs, shortFoodName, type ReminderRow } from '../lib/fuelingCalendar';
import { clock, type ScheduleSlot } from '../lib/fuelingSchedule';

const trim = (n: number) => String(Number(n.toFixed(1)));
const two = (n: number) => String(n).padStart(2, '0');

function tomorrow(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Turns the run-day schedule into a calendar file with one alert per row, so the food and sip amount show up
 * on a phone (and on a watch that mirrors that phone's calendar notifications). Made on the device; nothing is
 * sent anywhere. */
export function FuelingReminders({
  slots,
  distance,
  metric,
  drinkPerSlot,
  fluidText,
  onClose,
}: {
  slots: ScheduleSlot[];
  distance: number | null;
  metric: boolean;
  drinkPerSlot: number;
  fluidText: (ml: number) => string;
  onClose: () => void;
}) {
  const [date, setDate] = useState(tomorrow);
  const [time, setTime] = useState('06:00');
  const [before, setBefore] = useState('0');

  const startAt = date && time ? new Date(`${date}T${time}:00`) : null;
  const valid = startAt != null && !Number.isNaN(startAt.getTime());
  const inPast = valid && startAt.getTime() < Date.now();

  function download() {
    if (!valid || startAt == null) return;
    const rows: ReminderRow[] = slots.map((s) => {
      const sip = `sip ${fluidText(s.fluidMl)}`;
      const food = s.eat ? `Eat ${s.eat.servings === 1 ? '' : `${trim(s.eat.servings)} × `}${shortFoodName(s.eat.item.name)}` : 'Drink only';
      const carbs = trim(s.foodCarbsG + drinkPerSlot);
      const where = s.distance != null ? ` · ${metric ? 'km' : 'mile'} ${trim(s.distance)}` : '';
      return {
        minute: s.minute,
        summary: `${food} · ${sip}`,
        description: `${s.eat ? `${s.eat.servings === 1 ? '' : `${trim(s.eat.servings)} × `}${s.eat.item.name}` : 'Drink only'}. ${sip}. About ${carbs} g of carbs. ${clock(s.minute)} into the run${where}. From your Runners Guru fueling plan; general guidance, not medical advice.`,
      };
    });
    const text = buildIcs(startAt, rows, Number(before));
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'race-day-fueling.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  return (
    <div className="rg-fl-remind" role="region" aria-label="Calendar reminders">
      <div className="rg-fl-remind-head">
        <strong>Reminders on your phone or watch</strong>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="rg-fl-note" style={{ margin: '4px 0 10px' }}>
        Download a calendar file with one reminder for each row of your schedule. Each alert says what to eat and how much to sip, at the right time. It is made on
        your device; nothing is sent anywhere.
      </p>
      {slots.length === 0 ? (
        <p className="rg-fl-note">The run is shorter than one interval, so there is nothing to remind you of.</p>
      ) : (
        <>
          <div className="rg-fl-remind-fields">
            <label className="rg-fl-remind-field">
              <span className="rg-fl-label">Race start date</span>
              <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="rg-fl-remind-field">
              <span className="rg-fl-label">Start time</span>
              <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <label className="rg-fl-remind-field">
              <span className="rg-fl-label">Alert</span>
              <select className="input" value={before} onChange={(e) => setBefore(e.target.value)}>
                <option value="0">At the time</option>
                <option value="1">1 minute before</option>
                <option value="2">2 minutes before</option>
              </select>
            </label>
          </div>
          {inPast && <p className="rg-fl-note">That start time has already passed, so those alerts will not ring. Pick a future date.</p>}
          <div className="rg-fl-remind-actions">
            <button type="button" className="btn btn-primary" disabled={!valid} onClick={download}>
              Download {slots.length} reminders (.ics)
            </button>
          </div>
          <p className="rg-fl-note" style={{ marginTop: 10 }}>
            On an iPhone, open the downloaded file and tap Add All. On Android, open it with your calendar app. Then check that your watch shows the alerts: the watch
            needs your calendar app's notifications turned on, and the phone connected by Bluetooth. Test it on a training run before race day. The times follow the
            clock on your phone, so set the start time to the local time of the race.
          </p>
        </>
      )}
    </div>
  );
}
