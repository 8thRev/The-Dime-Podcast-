// src/components/dinner/AdminTime.js
// Event-timezone time helpers for the admin console and the survey. Every
// schedule time is stored as an ISO instant and always shown and edited in
// the event's own IANA zone, never the browser's: an operator in Chicago
// setting up a Denver dinner must see Denver times.
//
// Formatting is assembled from formatToParts rather than toLocaleString so
// the server render and the browser render produce the same string (engines
// disagree on the space before AM/PM).

import { createElement } from 'react';

function parts(date, timeZone, opts) {
  const out = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone, ...opts }).formatToParts(date)) {
    out[p.type] = p.value;
  }
  return out;
}

function valid(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

// "Thu, Dec 3, 6:30 PM MST"
export function formatInZone(iso, timeZone, { withZone = true, withWeekday = true } = {}) {
  const d = valid(iso);
  if (!d) return 'Not set';
  try {
    const p = parts(d, timeZone, {
      weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
      hour12: true, timeZoneName: 'short',
    });
    const day = `${withWeekday ? `${p.weekday}, ` : ''}${p.month} ${p.day}`;
    const time = `${p.hour}:${p.minute} ${p.dayPeriod}`;
    return withZone ? `${day}, ${time} ${p.timeZoneName}` : `${day}, ${time}`;
  } catch {
    return d.toISOString();
  }
}

// The zone's short name right now, for labels: "MST".
export function zoneName(timeZone, at = new Date()) {
  try {
    return parts(at, timeZone, { timeZoneName: 'short' }).timeZoneName || timeZone;
  } catch {
    return timeZone;
  }
}

// ISO instant to the value a <input type="datetime-local"> wants, as wall
// time in the event zone: "2026-12-03T18:30".
export function toZonedInput(iso, timeZone) {
  const d = valid(iso);
  if (!d) return '';
  try {
    const p = parts(d, timeZone, {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  } catch {
    return '';
  }
}

// Offset of `timeZone` from UTC at instant `ms`, in minutes.
function offsetAt(ms, timeZone) {
  const p = parts(new Date(ms), timeZone, {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - ms) / 60000);
}

// Wall time in the event zone back to an ISO instant. Two passes settle the
// offset across a DST change; a wall time that does not exist (the spring
// forward hour) resolves to the later offset.
export function fromZonedInput(value, timeZone) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value || '');
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  try {
    let ms = wall - offsetAt(wall, timeZone) * 60000;
    ms = wall - offsetAt(ms, timeZone) * 60000;
    return new Date(ms).toISOString();
  } catch {
    return null;
  }
}

export function Time({ iso, tz, ...opts }) {
  return createElement(
    'time',
    { dateTime: iso || undefined, suppressHydrationWarning: true },
    formatInZone(iso, tz, opts),
  );
}
