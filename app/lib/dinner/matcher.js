// lib/dinner/matcher.js
// Seeded random tables under hard constraints (#119). Pure: no store, no
// clock. Nothing here reads seniority, popularity, role or the organizer
// flag, so the organizer enters the pool on identical terms.
//
// A guest is only ever placed where every one of their constraints holds.
// Nothing is relaxed to make a table: a guest who fits nowhere is left out
// with the honest reason.

import { BUDGETS, labelOf, DIETARY } from './options.js';
import { shuffle } from './random.js';

const AREA_RANK = { walkable: 0, 'short-ride': 1, anywhere: 2 };

export const budgetMax = (value) => BUDGETS.find((b) => b.value === value)?.max ?? 0;

// A guest who accepts a short ride also accepts walking distance: closer is
// never worse. So the furthest distance they ticked is their limit.
function areaOk(reg, venue) {
  const limit = Math.max(-1, ...(reg.areas || []).map((a) => AREA_RANK[a] ?? -1));
  return (AREA_RANK[venue.distance] ?? 99) <= limit;
}

const cuisineOk = (reg, venue) => (reg.cuisines || []).includes('flexible') || (reg.cuisines || []).includes(venue.cuisine);
const budgetOk = (reg, venue) => Number(venue.costHigh) <= budgetMax(reg.budget);
const dietaryOk = (reg, venue) => (reg.dietary || []).every((d) => (venue.dietarySupported || []).includes(d));
const slotOk = (reg, slotId) => (reg.slotIds || []).includes(slotId);

/** Every hard constraint for one guest at one venue and slot. */
export function compatible(reg, venue, slotId) {
  return (
    venue.active !== false &&
    (venue.slotIds || []).includes(slotId) &&
    slotOk(reg, slotId) &&
    cuisineOk(reg, venue) &&
    areaOk(reg, venue) &&
    budgetOk(reg, venue) &&
    dietaryOk(reg, venue)
  );
}

function venueSlots(event, venues) {
  const eventSlots = new Set((event.slots || []).map((s) => s.id));
  const out = [];
  for (const v of venues) {
    if (v.active === false) continue;
    for (const slotId of v.slotIds || []) if (eventSlots.has(slotId)) out.push({ venue: v, slotId });
  }
  return out;
}

/** The first constraint that rules a guest out everywhere, in plain words. */
export function unmatchedReason(reg, event, venues) {
  const pairs = venueSlots(event, venues);
  if (!pairs.length) return 'No restaurant is set up for this dinner yet.';
  const checks = [
    [(p) => slotOk(reg, p.slotId), 'None of the restaurants has a table at a time you picked.'],
    [(p) => budgetOk(reg, p.venue), 'None of the restaurants fits within your budget.'],
    [
      (p) => dietaryOk(reg, p.venue),
      `None of the restaurants could confirm they accommodate ${(reg.dietary || []).map((d) => labelOf(DIETARY, d).toLowerCase()).join(', ')}.`,
    ],
    [(p) => cuisineOk(reg, p.venue), 'None of the restaurants serves a cuisine you picked.'],
    [(p) => areaOk(reg, p.venue), 'None of the restaurants is within the distance you picked.'],
  ];
  for (const [ok, reason] of checks) if (!pairs.some(ok)) return reason;
  if (!pairs.some((p) => compatible(reg, p.venue, p.slotId))) {
    return 'No single restaurant and time meets all of your preferences at once.';
  }
  return 'Not enough guests share a compatible restaurant and time to make a table.';
}

/**
 * @param {object} p
 * @param {object} p.event        minTable, maxTable, maxGroups, slots
 * @param {object[]} p.venues
 * @param {object[]} p.registrations  eligible guests only (verified, unseated)
 * @param {object[]} p.existingGroups groups already offered; their seats are kept
 * @param {string} p.seed
 * @returns {{ seed, groups: [{ key, venueId, slotId, capacity, memberIds, reasons }], unmatched: [{ id, reason }] }}
 */
export function matchGuests({ event, venues, registrations, existingGroups = [], seed }) {
  const minTable = Number(event.minTable) || 4;
  const maxTable = Number(event.maxTable) || 8;
  const maxGroups = Number(event.maxGroups) || 2;

  // Sort before shuffling so the output depends on the seed, not on the
  // order the store happened to return rows in.
  const pool = shuffle(
    [...registrations].sort((a, b) => a.seq - b.seq),
    `${seed}:guests`
  );
  const pairs = shuffle(
    venueSlots(event, venues).sort((a, b) => (`${a.venue.id}:${a.slotId}` < `${b.venue.id}:${b.slotId}` ? -1 : 1)),
    `${seed}:venues`
  );

  // Seats already promised at a venue and time stay promised.
  const used = new Map();
  for (const g of existingGroups) {
    const k = `${g.venueId}:${g.slotId}`;
    used.set(k, (used.get(k) || 0) + (g.capacity || 0));
  }

  const assigned = new Set();
  const groups = [];
  let groupsLeft = Math.max(0, maxGroups - existingGroups.length);

  while (groupsLeft > 0) {
    let best = null;
    for (const p of pairs) {
      const room = Math.min(maxTable, Number(p.venue.capacity || 0) - (used.get(`${p.venue.id}:${p.slotId}`) || 0));
      if (room < minTable) continue;
      const fits = pool.filter((r) => !assigned.has(r.id) && compatible(r, p.venue, p.slotId));
      if (fits.length < minTable) continue;
      // Most compatible guests wins; ties keep the seeded order.
      if (!best || fits.length > best.fits.length) best = { ...p, room, fits };
    }
    if (!best) break;
    const members = best.fits.slice(0, best.room);
    members.forEach((r) => assigned.add(r.id));
    const k = `${best.venue.id}:${best.slotId}`;
    // The whole table is held, not just the seats filled now, so a second
    // table at the same venue and time can never overbook it.
    used.set(k, (used.get(k) || 0) + best.room);
    const slot = (event.slots || []).find((s) => s.id === best.slotId);
    groups.push({
      key: `T${groups.length + 1}`,
      venueId: best.venue.id,
      slotId: best.slotId,
      capacity: best.room,
      memberIds: members.map((r) => r.id),
      reasons: [
        `Every guest is free at ${slot?.label || best.slotId}.`,
        `${best.venue.name} costs up to $${best.venue.costHigh}, within every guest's budget.`,
        `${best.venue.name} accepts every guest's cuisine, distance and dietary needs.`,
        `${members.length} of ${best.fits.length} compatible guests seated, capacity ${best.room}.`,
      ],
    });
    groupsLeft--;
  }

  const unmatched = pool
    .filter((r) => !assigned.has(r.id))
    .map((r) => {
      const fitsSomewhere = pairs.some((p) => compatible(r, p.venue, p.slotId));
      return {
        id: r.id,
        reason: fitsSomewhere && groups.length
          ? 'The tables that fit your preferences are full.'
          : unmatchedReason(r, event, venues),
      };
    });

  return { seed, groups, unmatched };
}
