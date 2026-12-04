// lib/dinner/clock.js
// One clock for every dinner decision, so tests can move time across a
// cutoff or a DST change without sleeping or mocking Date globally.

let override = null;

export function now() {
  return override ? new Date(override()) : new Date();
}

export const nowIso = () => now().toISOString();

/** Tests only. Pass a function returning a Date or ms, or null to reset. */
export function _setClock(fn) {
  override = fn;
}
