// src/components/dinner/format.js
// Every time a guest sees is in the event's own timezone, never the
// browser's: someone checking an offer from home the week before a Denver
// show has to read the Denver time. Intl does the zone math, including DST.

function fmt(iso, timeZone, options) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone, ...options }).format(date);
  } catch {
    // An unknown zone string should not take the page down.
    return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(date) + ' UTC';
  }
}

/** "Wednesday, March 4" */
export const formatDay = (iso, tz) => fmt(iso, tz, { weekday: 'long', month: 'long', day: 'numeric' });

/** "6:30 PM MST" */
export const formatTime = (iso, tz) => fmt(iso, tz, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

/** "Wed, Mar 4, 6:00 PM MST" */
export const formatDateTime = (iso, tz) =>
  fmt(iso, tz, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

/**
 * dinnerDate is a calendar date ('YYYY-MM-DD'), not an instant. Formatting it
 * at noon UTC keeps it on the same day in every zone on the continent.
 */
export const formatDinnerDate = (ymd) =>
  ymd ? fmt(`${ymd}T12:00:00Z`, 'UTC', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : '';

/** "2 days, 4 hours" style, coarse on purpose. Empty once passed. */
export function timeLeft(iso, now = Date.now()) {
  const ms = new Date(iso).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const mins = Math.floor(ms / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const rest = mins % 60;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (days > 0) return hours ? `${plural(days, 'day')}, ${plural(hours, 'hour')}` : plural(days, 'day');
  if (hours > 0) return rest ? `${plural(hours, 'hour')}, ${plural(rest, 'minute')}` : plural(hours, 'hour');
  return mins > 0 ? plural(mins, 'minute') : 'under a minute';
}

export const money = (n) => (Number.isFinite(n) ? `$${Math.round(n)}` : '');
