// The seeded matcher: hard constraints only, reproducible, fair to the
// organizer, never forced, honest about why someone was left out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchGuests, compatible } from '../../lib/dinner/matcher.js';

const event = { minTable: 4, maxTable: 8, maxGroups: 2, slots: [{ id: 's1', label: '6:30 PM' }, { id: 's2', label: '8 PM' }] };
const venue = (o = {}) => ({ id: 'v1', name: 'V1', active: true, slotIds: ['s1'], cuisine: 'american', distance: 'walkable', costHigh: 55, dietarySupported: ['vegetarian'], capacity: 8, ...o });
const guest = (i, o = {}) => ({ id: `g${String(i).padStart(2, '0')}`, seq: i, slotIds: ['s1'], cuisines: ['flexible'], areas: ['anywhere'], budget: 'up-to-60', dietary: [], segment: 'brands', ...o });
const guests = (n, o) => Array.from({ length: n }, (_, i) => guest(i + 1, o));

test('every hard constraint is enforced', () => {
  const v = venue();
  assert.equal(compatible(guest(1), v, 's1'), true);
  assert.equal(compatible(guest(1, { slotIds: ['s2'] }), v, 's1'), false, 'time');
  assert.equal(compatible(guest(1, { budget: 'up-to-40' }), v, 's1'), false, 'budget: costHigh 55 > 40');
  assert.equal(compatible(guest(1, { dietary: ['vegan'] }), v, 's1'), false, 'dietary');
  assert.equal(compatible(guest(1, { cuisines: ['italian'] }), v, 's1'), false, 'cuisine');
  assert.equal(compatible(guest(1, { areas: ['walkable'] }), venue({ distance: 'short-ride' }), 's1'), false, 'distance');
  assert.equal(compatible(guest(1, { areas: ['short-ride'] }), v, 's1'), true, 'a short ride also accepts walking distance');
  assert.equal(compatible(guest(1), venue({ active: false }), 's1'), false, 'archived venue');
});

test('same seed, same tables; different input order, same tables', () => {
  const regs = guests(12);
  const a = matchGuests({ event, venues: [venue()], registrations: regs, seed: 'abc' });
  const b = matchGuests({ event, venues: [venue()], registrations: [...regs].reverse(), seed: 'abc' });
  assert.deepEqual(a, b);
  const c = matchGuests({ event, venues: [venue()], registrations: regs, seed: 'xyz' });
  assert.notDeepEqual(a.groups[0].memberIds, c.groups[0].memberIds);
});

test('never over capacity or max table size, never under the minimum', () => {
  const out = matchGuests({ event, venues: [venue({ capacity: 6 })], registrations: guests(12), seed: 's' });
  assert.equal(out.groups.length, 1, 'one venue slot, capacity held');
  assert.equal(out.groups[0].memberIds.length, 6);
  assert.equal(out.unmatched.length, 6);
  assert.match(out.unmatched[0].reason, /full/);

  const small = matchGuests({ event, venues: [venue()], registrations: guests(3), seed: 's' });
  assert.equal(small.groups.length, 0, 'three guests is not a table: no forced match');
  assert.match(small.unmatched[0].reason, /Not enough guests share/);
});

test('incompatible budgets, dietary needs and times are left out with the honest reason', () => {
  const regs = [
    ...guests(4),
    guest(5, { budget: 'up-to-40' }),
    guest(6, { dietary: ['halal'] }),
    guest(7, { slotIds: ['s2'] }),
  ];
  const out = matchGuests({ event, venues: [venue()], registrations: regs, seed: 's' });
  assert.equal(out.groups.length, 1);
  assert.deepEqual(out.groups[0].memberIds.sort(), ['g01', 'g02', 'g03', 'g04']);
  const reason = Object.fromEntries(out.unmatched.map((u) => [u.id, u.reason]));
  assert.match(reason.g05, /budget/);
  assert.match(reason.g06, /halal/);
  assert.match(reason.g07, /time you picked/);
});

test('the organizer flag changes nothing', () => {
  const regs = guests(11);
  const plain = matchGuests({ event, venues: [venue()], registrations: regs, seed: 'fair' });
  for (const i of [0, 5, 10]) {
    const flagged = regs.map((r, j) => (j === i ? { ...r, isOrganizer: true } : r));
    const out = matchGuests({ event, venues: [venue()], registrations: flagged, seed: 'fair' });
    assert.deepEqual(out.groups.map((g) => g.memberIds), plain.groups.map((g) => g.memberIds));
  }
  // Across many seeds every guest is seated about equally often.
  const seated = new Map();
  for (let s = 0; s < 400; s++) {
    for (const id of matchGuests({ event, venues: [venue()], registrations: regs, seed: `s${s}` }).groups[0].memberIds) {
      seated.set(id, (seated.get(id) || 0) + 1);
    }
  }
  const counts = [...seated.values()];
  assert.ok(Math.max(...counts) - Math.min(...counts) < 80, `spread ${counts}`);
});

test('two tables when demand allows, re-run keeps existing seats', () => {
  const venues = [venue(), venue({ id: 'v2', name: 'V2', slotIds: ['s2'] })];
  const regs = [...guests(6), ...Array.from({ length: 5 }, (_, i) => guest(20 + i, { slotIds: ['s2'] }))];
  const out = matchGuests({ event, venues, registrations: regs, seed: 's' });
  assert.equal(out.groups.length, 2);
  const rerun = matchGuests({ event, venues, registrations: regs.slice(6), existingGroups: [{ venueId: 'v1', slotId: 's1', capacity: 8 }], seed: 's' });
  assert.equal(rerun.groups.length, 1, 'only one more table allowed (maxGroups 2)');
  assert.equal(rerun.groups[0].venueId, 'v2');
});
