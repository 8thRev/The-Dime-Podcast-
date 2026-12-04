// lib/dinner/opentable.js
// Copy-ready reservation note for the manual OpenTable (or direct) booking
// step, from the #119 comment. Headcount and alias only: no names, no
// identities. Dietary needs go in as counts, because the venue needs them and
// signup says they may be shared with the restaurant without names.

import { DIETARY, labelOf } from './options.js';

export function openTableNote({ headcount, alias, dietary = [] }) {
  const counts = new Map();
  for (const d of dietary) counts.set(d, (counts.get(d) || 0) + 1);
  const needs = [...counts.entries()].map(([d, n]) => `${labelOf(DIETARY, d).toLowerCase()} (${n})`);
  const lines = [
    `We're organizing a casual dinner through The Dime for ${headcount} professionals attending a nearby industry conference. ` +
      `Most will be meeting for the first time. Guests will arrive independently under ${alias}. ` +
      `If possible, we'd love a round table or quieter area that encourages conversation, and seating as guests arrive. ` +
      `Everyone pays their own way; can you accommodate individual checks? ` +
      `If there's a signature appetizer you'd recommend, we'd love to hear about it. ` +
      `Thanks for helping us bring some new people together.`,
  ];
  if (needs.length) lines.push(`Dietary accommodations requested: ${needs.join(', ')}.`);
  return lines.join('\n\n');
}
