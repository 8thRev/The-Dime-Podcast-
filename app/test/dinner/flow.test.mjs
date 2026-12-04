// End to end on the memory store: offer, RSVP, gate, reservation,
// confirmation, day-of, feedback, plus the unhappy paths from #119.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  reset, service, makeEvent, verifiedGuest, matchAndRelease, outbox, mailsFor, lastMail,
  setNow, cron, admin, adminView, withTx,
} from './_helpers.mjs';
import { mintToken } from '../../lib/dinner/core.js';

async function offers(refs) {
  return Object.fromEntries(refs.map((ref) => [ref, lastMail(ref, 'offer')?.token]));
}

test('happy path: offer, RSVP, gate, reserve, confirm once, day-of, feedback', async () => {
  reset();
  const { eventId } = await makeEvent();
  const guests = [];
  for (let i = 0; i < 8; i++) guests.push(await verifiedGuest());
  const refs = guests.map((g) => g.ref);

  setNow('2026-03-08T01:30:00Z');
  await cron();
  let view = await adminView(eventId);
  assert.equal(view.event.status, 'matching');
  assert.ok(view.draft && view.draft.groups.length === 1, 'draft made automatically at close');
  assert.ok(view.alerts.some((a) => a.kind === 'match-ready'));
  await admin('match.approve', { eventId });
  await cron();
  assert.equal(outbox.filter((m) => m.purpose === 'offer').length, 0, 'nothing before the release time');

  setNow('2026-03-08T15:05:00Z');
  await cron();
  const tokens = await offers(refs);
  assert.equal(Object.values(tokens).filter(Boolean).length, 8);
  assert.match(lastMail(refs[0], 'offer').subject, /Look who's coming to dinner/);

  const ov = await service.getTokenView('offer', tokens[refs[0]]);
  assert.equal(ov.offer.status, 'offered');
  assert.equal(ov.offer.guestCount, 8);
  assert.equal(ov.offer.reservation, 'pending');
  assert.equal(ov.offer.guests.filter((g) => g.isYou).length, 1);
  const json = JSON.stringify(ov);
  for (const g of guests) assert.ok(!json.includes('@example.test'), 'no emails');
  assert.ok(!/Guest\d+"/.test(json.replace(/"Guest \d+"/g, '')), 'no first names');

  for (const ref of refs.slice(0, 6)) {
    const res = await service.rsvp({ token: tokens[ref], response: 'accept' });
    assert.equal(res.offer.status, 'accepted');
  }
  // Idempotent accept
  assert.equal((await service.rsvp({ token: tokens[refs[0]], response: 'accept' })).offer.status, 'accepted');
  await service.rsvp({ token: tokens[refs[6]], response: 'decline' });

  setNow('2026-03-08T17:31:00Z'); // 11:31 MDT
  await cron();
  const reminders = outbox.filter((m) => /Still in for dinner/.test(m.subject));
  assert.deepEqual(reminders.map((m) => m.ref), [refs[7]], 'one reminder, only to the guest who has not answered');
  await cron();
  assert.equal(outbox.filter((m) => /Still in for dinner/.test(m.subject)).length, 1);

  setNow('2026-03-08T19:01:00Z'); // past the 1pm deadline
  await cron();
  await assert.rejects(service.rsvp({ token: tokens[refs[7]], response: 'accept' }), { status: 409 });
  view = await adminView(eventId);
  const group = view.groups[0];
  assert.equal(group.status, 'awaiting-reservation');
  const alert = outbox.find((m) => /Book .*6 confirmed/.test(m.subject));
  assert.ok(alert, 'admin told to book');
  assert.match(alert.text, /for 6 professionals attending a nearby industry conference/);
  assert.match(group.openTableNote, /under The Dime table A/);

  await assert.rejects(admin('group.reserve', { eventId, groupId: group.id, reservationRef: 'OT-1', alias: 'Dime', confirmedCapacity: 5 }), { status: 409 });
  await admin('group.reserve', { eventId, groupId: group.id, reservationRef: 'OT-1', alias: 'The Dime, party of 6', confirmedCapacity: 6, tableNote: 'Round table' });
  await cron();
  await cron();
  const confirms = outbox.filter((m) => /You've got dinner plans/.test(m.subject));
  assert.equal(confirms.length, 6, 'one confirmation each, no duplicates');
  assert.match(confirms[0].text, /The Dime, party of 6/);
  const plansToken = lastMail(refs[0], 'plans').token;
  const pv = await service.getTokenView('plans', plansToken);
  assert.equal(pv.plans.status, 'confirmed');
  assert.equal(pv.plans.guestCount, 6);
  assert.equal(pv.plans.canCancel, true);

  setNow('2026-03-08T22:31:00Z'); // 2h before 6:30pm MDT
  await cron();
  const dayOf = outbox.filter((m) => /Dinner tonight/.test(m.subject));
  assert.equal(dayOf.length, 6);
  assert.ok(dayOf.every((m) => m.purpose === 'plans'), 'day-of asks for nothing; no reconfirmation');

  setNow('2026-03-09T15:01:00Z'); // 9am MDT next day
  await cron();
  await cron();
  const fb = outbox.filter((m) => m.subject.endsWith('How was dinner?'));
  assert.equal(fb.length, 6, 'one survey per confirmed participant');
  assert.ok(fb[0].text.startsWith('Thanks for being part of our little experiment.'));
  assert.ok(fb[0].text.includes('Bryan / The Dime'));

  const fbToken = fb[0].token;
  await service.submitFeedback({ token: fbToken, attended: 'yes', experience: 'great', again: 'definitely', connection: 'yes', consentFutureDinners: true });
  await service.submitFeedback({ token: fbToken, attended: 'yes', experience: 'enjoyed', again: 'definitely', connection: 'yes', consentFutureDinners: false });
  const fv = await service.getTokenView('feedback', fbToken);
  assert.equal(fv.feedback.submitted, true);
  assert.equal(fv.feedback.answers.experience, 'enjoyed', 'second submit edits, not duplicates');
  const metrics = await service.getEventMetrics(eventId);
  assert.equal(metrics.feedback.responses, 1);
  assert.equal(metrics.feedback.futureDinnerOptIns, 0, 'unticking withdraws');
  assert.equal(metrics.funnel.reserved, 6);
  assert.equal(metrics.funnel.attended, 1);
  assert.equal(metrics.funnel.unknown, 5, 'non-respondents stay unknown');
  assert.deepEqual(metrics.signal.attendanceRate, [1, 6]);
  assert.equal(metrics.signal.viableTable, true);
  assert.equal(metrics.signal.majorityPositive, false, 'one response is not a signal');
});

test('accept race never exceeds capacity; accept/cancel races are idempotent', async () => {
  reset();
  const { eventId } = await makeEvent({}, [{ capacity: 8 }]);
  const refs = [];
  for (let i = 0; i < 9; i++) refs.push((await verifiedGuest()).ref);
  await matchAndRelease(eventId);
  const view = await adminView(eventId);
  const group = view.groups[0];
  // Force an over-offer (as a buggy path might) and race every accept.
  const extraReg = view.registrations.find((r) => r.waitlisted);
  const extraToken = await withTx(async (r) => {
    await r.update('registrations', extraReg.id, { status: 'offered' });
    const [m] = [await r.insert('memberships', { id: 'extra', eventId, groupId: group.id, registrationId: extraReg.id, state: 'offered', active: true, version: 1, offerExpiresAt: '2026-03-08T19:00:00.000Z', sendAt: '2026-03-08T15:00:00.000Z' })];
    return mintToken(r, { purpose: 'offer', registrationId: extraReg.id, eventId, membershipId: m.id, expiresAt: '2026-03-10T00:00:00.000Z', now: new Date('2026-03-08T15:05:00Z') });
  });
  const tokens = [...refs.map((ref) => lastMail(ref, 'offer')?.token).filter(Boolean), extraToken];
  assert.equal(tokens.length, 9);
  const results = await Promise.allSettled(tokens.map((token) => service.rsvp({ token, response: 'accept' })));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 8);
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.status, 409);

  const both = await Promise.all([service.rsvp({ token: tokens[0], response: 'accept' }), service.rsvp({ token: tokens[0], response: 'accept' })]);
  assert.deepEqual(both[0].offer.status, both[1].offer.status);

  setNow('2026-03-08T19:01:00Z');
  await cron();
  await admin('group.reserve', { eventId, groupId: group.id, reservationRef: 'OT', alias: 'Dime', confirmedCapacity: 8 });
  await cron();
  const plansToken = outbox.filter((m) => m.purpose === 'plans')[0].token;
  const [a, b] = await Promise.all([service.cancelPlans({ token: plansToken }), service.cancelPlans({ token: plansToken })]);
  assert.equal(a.plans.status, 'canceled');
  assert.equal(b.plans.status, 'canceled');
  assert.ok((await adminView(eventId)).alerts.some((x) => x.kind === 'headcount'));
  await assert.rejects(service.rsvp({ token: lastMail(outbox.find((m) => m.token === plansToken).ref, 'offer').token, response: 'accept' }), { status: 409 });
});

test('waitlist: a freed seat goes to a compatible guest; exhaustion and the minimum alert an admin', async () => {
  reset();
  const { eventId } = await makeEvent({}, [{ capacity: 4 }]);
  const refs = [];
  for (let i = 0; i < 5; i++) refs.push((await verifiedGuest()).ref);
  refs.push((await verifiedGuest({ budget: 'up-to-40' })).ref); // never compatible
  await matchAndRelease(eventId);
  let view = await adminView(eventId);
  const waiting = view.registrations.filter((r) => r.waitlisted).map((r) => r.ref);
  assert.equal(waiting.length, 2);
  const notices = outbox.filter((m) => /couldn't seat you/.test(m.subject));
  assert.equal(notices.length, 2, 'unmatched guests get an honest notice');
  assert.ok(notices.some((m) => /budget/.test(m.text)));

  const seated = refs.filter((r) => !waiting.includes(r));
  await service.rsvp({ token: lastMail(seated[0], 'offer').token, response: 'decline' });
  await cron();
  const wl = outbox.filter((m) => /A seat opened up/.test(m.subject));
  assert.equal(wl.length, 1, 'exactly one seat offered');
  assert.notEqual(wl[0].ref, refs[5], 'the incompatible guest is never offered it');
  await service.rsvp({ token: wl[0].token, response: 'decline' });
  view = await adminView(eventId);
  assert.ok(view.alerts.some((a) => a.kind === 'waitlist-exhausted'));

  await service.rsvp({ token: lastMail(seated[1], 'offer').token, response: 'accept' });
  setNow('2026-03-08T19:01:00Z');
  await cron();
  view = await adminView(eventId);
  assert.ok(view.alerts.some((a) => a.kind === 'below-minimum'), 'below four: a person decides');
  await assert.rejects(admin('group.reserve', { eventId, groupId: view.groups[0].id, reservationRef: 'x', alias: 'y', confirmedCapacity: 4 }), { status: 409 });

  await admin('group.cancel', { eventId, groupId: view.groups[0].id });
  await cron();
  const cancels = outbox.filter((m) => /canceled/.test(m.subject));
  assert.deepEqual(cancels.map((m) => m.ref), [seated[1]], 'only the guest still holding a seat is told');
});

test('material change asks for a fresh RSVP and stale plans links stop working', async () => {
  reset();
  const { eventId } = await makeEvent();
  const refs = [];
  for (let i = 0; i < 4; i++) refs.push((await verifiedGuest()).ref);
  await matchAndRelease(eventId);
  for (const ref of refs) await service.rsvp({ token: lastMail(ref, 'offer').token, response: 'accept' });
  setNow('2026-03-08T19:01:00Z');
  await cron();
  const groupId = (await adminView(eventId)).groups[0].id;
  await admin('group.reserve', { eventId, groupId, reservationRef: 'OT', alias: 'Dime', confirmedCapacity: 4 });
  await cron();
  const oldPlans = lastMail(refs[0], 'plans').token;

  // Booking fell through: venue moves the time.
  setNow('2026-03-08T19:30:00Z');
  await admin('group.materialChange', { eventId, groupId, summary: 'The restaurant moved us to 7:00 PM.' });
  await cron();
  const changes = outbox.filter((m) => /A change to your dinner/.test(m.subject));
  assert.equal(changes.length, 4);
  assert.match(changes[0].text, /moved us to 7:00 PM/);
  assert.equal((await service.getTokenView('plans', oldPlans)).state, 'expired');
  const ov = await service.getTokenView('offer', changes[0].token);
  assert.equal(ov.offer.material.changed, true);
  assert.equal(ov.offer.reservation, 'pending');

  for (const m of changes.slice(0, 4)) await service.rsvp({ token: m.token, response: 'accept' });
  await admin('group.reserve', { eventId, groupId, reservationRef: 'OT-2', alias: 'Dime', confirmedCapacity: 4 });
  setNow('2026-03-08T22:31:00Z');
  await cron();
  assert.equal(outbox.filter((m) => /You've got dinner plans/.test(m.subject)).length, 8, 'a second confirmation only because details changed');
  assert.equal(outbox.filter((m) => /Dinner tonight/.test(m.subject)).length, 4, 'old-version reminders skipped');
});

test('preview isolation: a guest sees only their own table, approved fields only', async () => {
  reset();
  const { eventId } = await makeEvent({}, [{ capacity: 4 }, { name: 'Second', slotIds: ['s2'], capacity: 4 }]);
  const a = [];
  const b = [];
  for (let i = 0; i < 4; i++) a.push((await verifiedGuest({ starter: `table one topic ${i}`, slotIds: ['s1'] })).ref);
  for (let i = 0; i < 4; i++) b.push((await verifiedGuest({ starter: `table two topic ${i}`, slotIds: ['s2'], shareStarter: i !== 0 })).ref);
  await matchAndRelease(eventId);
  const ov = await service.getTokenView('offer', lastMail(a[0], 'offer').token);
  const json = JSON.stringify(ov);
  assert.ok(!json.includes('table two'), 'nothing from the other table');
  assert.equal(ov.offer.guests.length, 4);
  const ovB = await service.getTokenView('offer', lastMail(b[1], 'offer').token);
  assert.equal(ovB.offer.guests.filter((g) => g.starter).length, 3, 'unshared starter is not shown');
  for (const g of ovB.offer.guests) assert.deepEqual(Object.keys(g).sort(), ['experience', 'isYou', 'label', 'region', 'segment', 'starter']);
});
