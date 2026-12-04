// Timezone and DST handling for cutoffs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { localToUtc, parseWhen, formatLocal } from '../../lib/dinner/time.js';

test('wall times convert with the offset in force on that date', () => {
  assert.equal(localToUtc('2026-03-07T18:00', 'America/Denver'), '2026-03-08T01:00:00.000Z'); // MST
  assert.equal(localToUtc('2026-03-08T13:00', 'America/Denver'), '2026-03-08T19:00:00.000Z'); // MDT
  assert.equal(localToUtc('2026-07-01T18:00', 'America/Phoenix'), '2026-07-02T01:00:00.000Z'); // no DST
});

test('spring-forward gap moves forward, fall-back picks the first occurrence', () => {
  assert.equal(localToUtc('2026-03-08T02:30', 'America/Denver'), '2026-03-08T09:30:00.000Z'); // shows 3:30 MDT
  assert.equal(localToUtc('2026-11-01T01:30', 'America/Denver'), '2026-11-01T07:30:00.000Z'); // 1:30 MDT, first
});

test('parseWhen keeps explicit instants and formats in the event zone', () => {
  assert.equal(parseWhen('2026-03-08T19:00:00Z', 'America/Denver'), '2026-03-08T19:00:00.000Z');
  assert.equal(parseWhen('2026-03-08T13:00:00-06:00', 'America/Denver'), '2026-03-08T19:00:00.000Z');
  assert.equal(parseWhen('nonsense', 'America/Denver'), null);
  assert.match(formatLocal('2026-03-08T19:00:00Z', 'America/Denver'), /1:00 PM MDT/);
  assert.match(formatLocal('2026-03-08T01:00:00Z', 'America/Denver'), /6:00 PM MST/);
});
