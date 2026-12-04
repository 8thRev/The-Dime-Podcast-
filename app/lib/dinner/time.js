// lib/dinner/time.js
// Every instant is stored as a UTC ISO string. Admins type wall-clock times
// in the event's timezone, so conversion has to be DST correct: a cutoff of
// "6pm Denver" means 6pm Denver on that date, whatever the offset is then.

const partsFormatters = new Map();

function partsIn(ms, tz) {
  let dtf = partsFormatters.get(tz);
  if (!dtf) {
    dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partsFormatters.set(tz, dtf);
  }
  return Object.fromEntries(dtf.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
}

function offsetMs(ms, tz) {
  const p = partsIn(ms, tz);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

export function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * 'YYYY-MM-DDTHH:mm' wall time in `tz` to a UTC ISO string. An ambiguous
 * fall-back time resolves to the first occurrence; a spring-forward time that
 * does not exist moves forward by the gap, which is what a clock on the wall
 * would show.
 */
export function localToUtc(local, tz) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(local));
  if (!m || !isValidTimezone(tz)) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  const o1 = offsetMs(wall, tz);
  const t1 = wall - o1;
  if (offsetMs(t1, tz) === o1) return new Date(t1).toISOString();
  const o2 = offsetMs(t1, tz);
  const t2 = wall - o2;
  if (offsetMs(t2, tz) === o2) return new Date(t2).toISOString();
  return new Date(t1).toISOString();
}

/** Accepts an ISO instant with Z or an offset, or a wall time in `tz`. */
export function parseWhen(value, tz) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value !== 'string' || !value) return null;
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(value)) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return localToUtc(value, tz);
}

/** 'Thursday, Dec 10, 6:30 PM MST' in the event timezone. */
export function formatLocal(iso, tz) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}

export function formatLocalTime(iso, tz) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(
    new Date(iso)
  );
}

/** 'YYYY-MM-DD' of an instant in `tz`. */
export function localDate(iso, tz) {
  const p = partsIn(new Date(iso).getTime(), tz);
  return `${p.year}-${p.month}-${p.day}`;
}

export const addMinutes = (iso, minutes) => new Date(new Date(iso).getTime() + minutes * 60000).toISOString();
export const addHours = (iso, hours) => addMinutes(iso, hours * 60);
export const addDays = (iso, days) => addMinutes(iso, days * 1440);
export const ms = (iso) => new Date(iso).getTime();
export const minIso = (...xs) => xs.filter(Boolean).sort()[0];
export const maxIso = (...xs) => xs.filter(Boolean).sort().at(-1);
