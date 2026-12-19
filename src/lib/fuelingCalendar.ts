/**
 * Calendar reminders for the run-day schedule: turns each row of the schedule into a short calendar event
 * ("Eat 0.5 × Banana · sip 7.3 oz") with an alert, as an iCalendar (.ics) file. Open it on a phone and the
 * events land in the calendar; a watch that mirrors that calendar's notifications shows the same text.
 *
 * Times are "floating" (no time zone), so they mean the same wall-clock time wherever the phone is when the
 * run happens. Pure string building; nothing is stored or sent. Not medical advice.
 */

export interface ReminderRow {
  /** Minutes from the start of the run. */
  minute: number;
  /** Short line shown as the alert: what to eat and how much to sip. */
  summary: string;
  /** Longer text shown when the event is opened. */
  description: string;
}

/** Keeps just the name of a food for a small screen: drops "(a rice ball)" and everything after the first comma. */
export function shortFoodName(name: string): string {
  return name.replace(/\s*\([^)]*\)/g, '').split(',')[0].trim() || name;
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** A wall-clock time in iCalendar's floating format, such as 20261220T062000. */
function floating(d: Date): string {
  return `${pad(d.getFullYear(), 4)}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function utcStamp(d: Date): string {
  return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** Escapes text for an iCalendar value: backslash, semicolon, comma and line breaks. */
function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

const encoder = new TextEncoder();

/** Folds a content line to at most 75 bytes per line (continuation lines start with a space), never splitting a character. */
function fold(line: string): string {
  if (encoder.encode(line).length <= 75) return line;
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = encoder.encode(ch).length;
    if (bytes + b > limit) {
      out.push(current);
      current = ' ';
      bytes = 1;
      limit = 75;
    }
    current += ch;
    bytes += b;
  }
  out.push(current);
  return out.join('\r\n');
}

/**
 * The calendar file text. `start` is the wall-clock time the run begins; each row becomes a 5-minute event
 * at start + minute, with a display alert `alertMinutesBefore` minutes ahead (0 means at the time).
 * `now` only sets the file's creation stamp, and is a parameter so the output can be tested.
 */
export function buildIcs(start: Date, rows: ReminderRow[], alertMinutesBefore: number, now: Date = new Date()): string {
  const stamp = utcStamp(now);
  const uidBase = `${stamp}-${Math.round(start.getTime() / 60000)}`;
  const trigger = alertMinutesBefore > 0 ? `-PT${Math.round(alertMinutesBefore)}M` : 'PT0S';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//The Runners Guru//Race-day fueling//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Race-day fueling',
  ];
  for (const r of rows) {
    const at = new Date(start.getTime() + r.minute * 60000);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uidBase}-${r.minute}@therunnersguru.com`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${floating(at)}`,
      'DURATION:PT5M',
      `SUMMARY:${escapeText(r.summary)}`,
      `DESCRIPTION:${escapeText(r.description)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(r.summary)}`,
      `TRIGGER:${trigger}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
