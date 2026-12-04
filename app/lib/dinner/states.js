// lib/dinner/states.js
// The state machines from #119. Every status change goes through
// transition(), so an illegal move (accepting an expired offer, reserving a
// canceled group) is a 409 rather than a quietly corrupted row.

import { conflict } from './errors.js';

export const REGISTRATION = {
  interested: ['verified', 'withdrawn', 'canceled'],
  verified: ['offered', 'waitlisted', 'withdrawn', 'canceled'],
  waitlisted: ['offered', 'withdrawn', 'canceled'],
  offered: ['offered', 'accepted', 'confirmed', 'declined', 'expired', 'withdrawn', 'canceled'],
  accepted: ['offered', 'confirmed', 'declined', 'canceled'],
  confirmed: ['offered', 'canceled'],
  declined: [],
  expired: [],
  withdrawn: ['interested'],
  canceled: [],
};

export const MEMBERSHIP = {
  offered: ['offered', 'accepted', 'confirmed', 'declined', 'expired', 'withdrawn', 'canceled'],
  accepted: ['offered', 'confirmed', 'declined', 'canceled'],
  confirmed: ['offered', 'canceled'],
  declined: [],
  expired: [],
  withdrawn: [],
  canceled: [],
};

export const GROUP = {
  offered: ['awaiting-reservation', 'reserved', 'canceled'],
  'awaiting-reservation': ['offered', 'reserved', 'canceled'],
  reserved: ['offered', 'completed', 'canceled'],
  completed: [],
  canceled: [],
};

export const EVENT = {
  draft: ['open', 'canceled'],
  open: ['closed', 'canceled'],
  closed: ['open', 'matching', 'canceled'],
  matching: ['offered', 'canceled'],
  offered: ['reserved', 'completed', 'canceled'],
  reserved: ['offered', 'completed', 'canceled'],
  completed: [],
  canceled: [],
};

// Seat-holding membership states. Mirrors the `active` column, which carries
// the one-live-seat-per-guest unique index.
export const ACTIVE_STATES = ['offered', 'accepted', 'confirmed'];
export const SEATED_STATES = ['accepted', 'confirmed'];

const MACHINES = { registration: REGISTRATION, membership: MEMBERSHIP, group: GROUP, event: EVENT };

export function canTransition(kind, from, to) {
  return (MACHINES[kind][from] || []).includes(to);
}

export function assertTransition(kind, from, to, message) {
  if (!canTransition(kind, from, to)) throw conflict(message || `That is not possible right now (${kind} is ${from}).`);
}
